#pragma once
// ─────────────────────────────────────────────────────────────────────────────
// SmmbLink — ทุกอย่างที่ตู้ "คุยกับเซิร์ฟเวอร์" อยู่ในไลบรารีนี้ที่เดียว
//   ลายเซ็น HMAC · HTTPS · นาฬิกาจากเซิร์ฟเวอร์ · boot / report / events · long-poll
//   งานตรวจ/ทดสอบ (ready → result) · คำสั่งจากเว็บ (wifi_reset / beep / ota) · อัปเดตเฟิร์มแวร์
//
// ทีม Hardware: ไม่ต้องแก้ไฟล์ในไลบรารีนี้ — เขียนฝั่งฮาร์ดแวร์ (กล้อง เสียง Wi-Fi หลับลึก) แล้วต่อผ่าน LinkHooks
// สัญญากับเซิร์ฟเวอร์: docs/SMMB_โปรโตคอลตู้-เซิร์ฟเวอร์.md · คู่มือ: lib/smmb_link/README.md
// แก้สูตรลายเซ็น = แก้ link_signer.cpp + backend/src/box/box-crypto.ts + โปรโตคอล §1.1 พร้อมกัน
// ─────────────────────────────────────────────────────────────────────────────
#include <Arduino.h>

// ── ค่าที่ต้องเขียนลงบอร์ด (ต่อ 1 ตู้) ─────────────────────────────────────────
struct LinkCredentials
{
  String url;    // เช่น https://hub.sjp-dev.net/smmb-api (ไม่มี / ท้าย · path ถูกนำไปเซ็นด้วย)
  String boxId;  // BX-00003
  String secret; // device_secret hex 64 ตัว (ห้ามพิมพ์ลง log)
};

// ── ค่าจากเซิร์ฟเวอร์ (config ในคำตอบ boot / report / long-poll) ──────────────
#define LINK_MAX_WINDOWS 8
struct BoxConfig
{
  uint32_t ver = 0;
  uint8_t windowCount = 0;
  uint16_t winStart[LINK_MAX_WINDOWS]; // นาทีนับจากเที่ยงคืน (เวลาไทย)
  uint16_t winEnd[LINK_MAX_WINDOWS];
  uint16_t reportAt = 23 * 60 + 30;
  uint8_t scanTimeoutS = 20;
  uint8_t maxAttempts = 3;
  bool flashWhenDark = true;
  uint8_t longpollWaitS = 50;
  /** ประหยัดไฟ Wi-Fi (modem sleep) — ค่าเริ่มต้นปิด (เสถียรกว่าบน Wi-Fi อ่อน) · เซิร์ฟเวอร์ตั้งเฉพาะตู้ที่สัญญาณดี */
  bool wifiPowerSave = false;
  /** true = หลับลึกนอกเวลาตรวจ (ปิด Wi-Fi + CPU) ตื่นก่อนต้นช่วงตรวจ · false (ค่าเริ่มต้น) = ถือ long-poll ตลอด */
  bool sleepOutsideWindow = false;
};
/** config ปัจจุบัน (ไลบรารีอัปเดตเองเมื่อเซิร์ฟเวอร์ส่งมา · ฝั่งแอปโหลดค่าที่จำไว้ตอนเปิดเครื่องด้วย linkParseConfig) */
extern BoxConfig boxConfig;
/** แปลง JSON object "config" → BoxConfig (ไม่แตะ ver) · false = รูปแบบผิด */
bool linkParseConfig(const String &json, BoxConfig &out);

// ── ค่าที่อยู่รอดตอนหลับลึก (เก็บใน RTC memory ของไลบรารี) ─────────────────────
struct LinkRtc
{
  uint32_t awakeUntil = 0; // UTC — ถือ long-poll ถึงเวลานี้แม้นอกเวลาตรวจ (จาก awake_s ของ boot)
  uint32_t wakeCount = 0;  // ฝั่งแอปนับ (ทุกครั้งที่ setup())
  uint32_t jobsDone = 0;   // ไลบรารีนับ · ล้างหลัง report สำเร็จ
  uint32_t scanFail = 0;   // ไลบรารีนับ · ล้างหลัง report สำเร็จ
  uint32_t wifiFail = 0;   // ฝั่งแอปนับ (ต่อ Wi-Fi ไม่ได้) · ล้างหลัง report สำเร็จ
  // (0.2.41–0.2.45 เคยเก็บ photoStep ตรงนี้ — ใช้ไม่ได้: RTC_DATA_ATTR ถูกล้างเมื่อรีเซ็ตด้วย watchdog/panic รอดแค่หลับลึก · 0.2.46 ใช้ linkCrumb แทน)
  uint8_t photoStep = 0;
};
extern LinkRtc linkRtc;

// ── จุดที่ตู้กำลังทำอยู่ (0.2.46) — รอดการรีเซ็ตด้วย watchdog/panic/ไฟตก (RTC_NOINIT) ─────────
// ตู้ค้างแล้วรีเซ็ต → บูตถัดไปส่ง event `crash_trace { stage, detail, stage_ms, prev_stage, reset, reset_code }` ขึ้น D04
// เลข stage (แสดงเป็นข้อความที่หน้าแอดมิน admin-box-reports.ts · เพิ่มเลขใหม่ต้องเพิ่มที่นั่นด้วย):
//   1 long-poll · 2 รายงานรายวัน · 3 ซิงก์นาฬิกา · 4 เตรียมหลับลึก · 5 ต่อ Wi-Fi · 6 boot
//   10 ได้งาน · 11 เสียงพร้อม · 12 เปิดกล้อง · 13 ส่ง ready · 14 วัดแสง
//   20+n สแกนรอบ n · 30+n ส่งผลรอบ n · 40 เสียงผ่าน · 41 เสียงลองใหม่/ไม่ผ่าน
//   51 Snapface เตรียม · 52 รอจังหวะ · 53 ถ่าย · 54 ปิดกล้องหลังถ่าย · 55 เข้ารหัส · 56 ส่งรูป · 57 ส่งสรุป
//   60 ปิดกล้องจบงาน · 61 จบงาน
void linkCrumb(uint16_t stage, uint16_t detail = 0);

// ── ผลอ่าน QR จากกล้อง (ฝั่งฮาร์ดแวร์คืนค่านี้) ──────────────────────────────
struct LinkScan
{
  bool ok = false;
  String text;           // ข้อความใน QR ตามที่อ่านได้ (ไม่ต้องตรวจ/ถอด — เซิร์ฟเวอร์ตัดสิน)
  uint32_t ms = 0;       // ใช้เวลาอ่านกี่ ms
  uint16_t frames = 0;   // จำนวนเฟรมที่ลอง (ไว้วินิจฉัย · ไม่มีใส่ 0)
  uint16_t qrShapes = 0; // เห็นรูปร่าง QR กี่ครั้ง (ไว้วินิจฉัย · ไม่มีใส่ 0)
  uint16_t widestPx = 0; // ความกว้างรูปทรง QR ใหญ่สุดที่เห็น (px · ไม่มีใส่ 0)
  uint8_t brightness = 0; // ความสว่างกลางภาพ 0..255 (ไม่มีใส่ 0)
  String err;            // ข้อผิดพลาดถอดรหัสล่าสุด (ไม่มี = ว่าง)
};

// ── จุดต่อกับฮาร์ดแวร์ — ทีม Hardware เขียนฟังก์ชันเหล่านี้ ─────────────────────
// ช่องที่ไม่ใส่ (nullptr) = ไม่มีฟีเจอร์นั้น ไลบรารีข้ามให้ (ยกเว้นที่เขียนว่า "ต้องมี")
struct LinkHooks
{
  LinkCredentials (*credentials)() = nullptr;           // ต้องมี · อ่านค่าล่าสุดทุกครั้ง (แก้จาก serial/portal ได้ทันที)
  bool (*cameraStart)() = nullptr;                      // ต้องมี · เปิดกล้อง (เปิดเฉพาะตอนมีงาน)
  void (*cameraStop)() = nullptr;                       // ต้องมี
  LinkScan (*scanQr)(uint32_t timeoutMs) = nullptr;     // ต้องมี · อ่าน QR ภายในเวลา ได้ข้อความแรกที่ถอดได้
  bool (*cameraAutoFlash)(bool allowed) = nullptr;      // เปิดไฟถ้ามืดและ allowed · คืนว่าไฟเปิดอยู่ไหม
  /** ภาพสดเฉพาะงานทดสอบ: ไลบรารีส่ง sink มา ให้เรียก sink(jpeg,len) ทุก intervalMs ระหว่างสแกน · sink=nullptr = หยุด
   *  งานตรวจจริงไลบรารีส่ง nullptr เสมอ (ตู้ไม่ส่งภาพตอนเจ้าหน้าที่ตรวจ) */
  void (*setPreviewSink)(void (*sink)(const uint8_t *jpeg, size_t len), uint32_t intervalMs) = nullptr;
  /** Snapface: เรียกทันทีที่ตรวจผ่าน เพื่อสลับกล้องเป็นโหมดถ่ายใบหน้าและรอแสงนิ่ง · ไม่ใส่ = ถ่ายด้วยโหมดเดิม */
  bool (*preparePhoto)() = nullptr;
  /** Snapface: ถ่าย JPEG ขณะกล้องยังเปิดอยู่ (ไลบรารีจะ free(*out) เอง) · ≤ 85 KB
   *  ไลบรารีเรียกที่เวลาสุ่ม 3–4.5 วิหลังเริ่มเตรียมกล้อง (ตอนเจ้าหน้าที่ลดมือถือลง) · ห้ามมีเสียง/ไฟบอกจังหวะถ่าย
   *  ไม่ใส่ = ไม่ส่งรูป (ตรวจผ่านได้ตามปกติ) */
  bool (*snapshotJpeg)(uint8_t **out, size_t *len) = nullptr;
  /** ส่งเสียง: "ready" "pass" "retry" "fail" "error" "wifi" (+ ชื่ออื่นจากคำสั่ง beep ของเว็บ) · false = ไม่รู้จักชื่อ */
  bool (*beep)(const char *pattern) = nullptr;
  void (*saveConfig)(const String &json, uint32_t ver) = nullptr; // จำ config ลง flash (โหลดคืนตอนเปิดเครื่อง)
  /** เจ้าของบ้านกด "เปลี่ยน Wi-Fi" ในเว็บ (ไลบรารี ack เซิร์ฟเวอร์แล้ว): ลืม Wi-Fi แล้วรีสตาร์ตเข้าโหมดตั้งค่า · ไม่ควร return */
  void (*wifiReset)() = nullptr;
  /** แอดมินกด "กลับสแตนบาย" ในเว็บ (ไลบรารี ack เซิร์ฟเวอร์แล้ว): ตั้งให้ถือ long-poll ตลอด ไม่หลับลึกนอกเวลาตรวจ · บันทึกค่าถาวร */
  void (*standby)() = nullptr;
  /** config จากเซิร์ฟเวอร์เปลี่ยน (รวม wifiPowerSave) — ฮาร์ดแวร์ตัดสินเองว่าจะเปิด/ปิด Wi-Fi modem sleep (เช่นโหมดอัตโนมัติตามสัญญาณ) · ไม่ใส่ = ใช้ค่า boxConfig.wifiPowerSave ตรง ๆ */
  void (*wifiPowerSaveChanged)() = nullptr;
};

/** เรียกครั้งเดียวใน setup() ก่อนใช้ฟังก์ชันอื่น · fwVersion = เวอร์ชันที่รายงานเซิร์ฟเวอร์ (ต้องตรงกับชื่อไฟล์ที่อัปโหลด OTA) */
void linkBegin(const LinkHooks &hooks, const char *fwVersion);

// ── ลำดับงานหลัก (เรียกจาก setup/loop ของแอป) ───────────────────────────────
/** POST /v1/box/boot (ลองซ้ำ 0/5/15/45 วิ) · ตั้งนาฬิกา + รับ config + awake_s + คำสั่ง · true = สำเร็จ */
bool linkBoot();
/** ส่ง boot สำเร็จแล้วในรอบไฟนี้ */
bool linkBooted();
/** เสียง error ของ "ปัญหาเชื่อมต่อที่วนซ้ำเอง" (Wi-Fi หลุด / boot ไม่ผ่าน / 401) — ร้องครั้งแรกแล้วเว้น 10 นาที
 *  ไม่ใช้กับ error ระหว่างงานตรวจ (เจ้าหน้าที่ยืนอยู่หน้าตู้ ต้องได้ยินทุกครั้ง) */
void linkBeepErrorQuiet();
/** POST /v1/box/report (รายงานรายวัน + ดึง config) · true = สำเร็จ (ตัวนับใน linkRtc ถูกล้าง) */
bool linkReport();

enum class LinkPoll
{
  Idle,       // 204 ไม่มีงาน — ถามต่อได้ทันที
  Handled,    // ได้งาน/คำสั่ง/config แล้วทำเสร็จ — ถามต่อได้ทันที
  AuthFailed, // 401 (box_id / secret / URL ผิด หรือนาฬิกาเพี้ยน) — รอแล้วค่อยลองใหม่
  Offline,    // ต่อไม่ได้ / timeout / 5xx — ตรวจ Wi-Fi รอแล้วลองใหม่ (ไม่เก็บไว้ส่งทีหลัง)
};
/** long-poll GET /v1/box/jobs 1 รอบ (ถือสายสูงสุด maxWaitS วิ) · ได้งาน → ทำงานจนจบในฟังก์ชันนี้ */
LinkPoll linkPollOnce(uint8_t maxWaitS = 25);
/** true ครั้งเดียวหลังงานตรวจจริง (type=inspect) เพิ่งตรวจ "ผ่าน" (รวมถ่าย Snapface เสร็จแล้ว) — ฝั่งแอปใช้ตัดสินใจหลับทันที · อ่านแล้วล้าง */
bool linkTakeInspectPass();

/** POST /v1/box/events แบบสั้น เช่น "camera_error" · jobId ไม่บังคับ */
void linkEvent(const char *type, const char *jobId = nullptr);
/** POST /v1/box/events ด้วย JSON ที่ผู้เรียกสร้างเอง (ต้องมี "type" เป็น a-z และ _ ไม่เกิน 40 ตัว · รวมไม่เกิน ~14 KB) · true = เซิร์ฟเวอร์รับแล้ว */
bool linkEventRaw(const String &jsonBody, uint32_t timeoutMs = 4000);

/** สาเหตุที่รีเซ็ตครั้งล่าสุด (power_on / deep_sleep / brownout / watchdog …) — ส่งไปกับ boot */
const char *linkResetReason();

// ── นาฬิกา (ตั้งจาก X-Server-Time · ตู้ไม่มี RTC/NTP) ─────────────────────────
uint32_t nowUtc(); // 0 = ยังไม่เคยตั้ง
bool clockSet();
void clockSetFrom(uint32_t serverTime);
/** ผลต่างนาฬิกาที่เจอตอนซิงก์ครั้งล่าสุดด้วยคำขอสั้น (linkPollOnce wait ≤ 2): เวลาเซิร์ฟเวอร์ − เวลาในตู้ก่อนตั้ง (วินาที)
 *  + = ตู้ช้ากว่าเซิร์ฟเวอร์ · ไว้วินิจฉัยนาฬิกาเพี้ยนข้ามการหลับลึก · Valid = false ถ้าครั้งนั้นตู้ยังไม่มีนาฬิกา (ไม่มีค่าเทียบ)
 *  ผู้เรียกควรตั้ง Valid = false ก่อนเรียกซิงก์ เพื่อรู้ว่ารอบนี้ได้ค่าใหม่จริงไหม */
extern int32_t linkLastClockDeltaS;
extern bool linkLastClockDeltaValid;

// ── ย้อนกลับเฟิร์มแวร์อัตโนมัติ (ตู้ปิดผนึกแล้ว แฟลชผ่านสายไม่ได้) ─────────────
/** เรียกต้น setup() · รุ่นที่มาทาง OTA จากเซิร์ฟเวอร์และยังไม่เคยต่อเซิร์ฟเวอร์สำเร็จ ถ้าบูตเกิน 3 ครั้งหรือผ่านไป 10 นาที → สลับกลับพาร์ทิชันเดิม */
void linkOtaGuardBegin(const char *fwVersion);
/** รุ่นนี้ได้คำตอบจากเซิร์ฟเวอร์แล้ว = ใช้ได้ (ไลบรารีเรียกเองใน linkRequest) */
void linkOtaGuardConfirm();

// ── อัปเดตเฟิร์มแวร์ ────────────────────────────────────────────────────────
/** OTA จากเซิร์ฟเวอร์ (คำสั่ง "ota" ไลบรารีเรียกเอง): โหลด GET /v1/box/firmware/<version> เซ็นลายเซ็น
 *  ตรวจขนาด + sha256 ก่อนสลับพาร์ทิชัน · true = ลงเสร็จ ผู้เรียกต้องรีสตาร์ต */
bool linkInstallFirmware(const String &version, size_t size, const String &sha256Hex);
/** แฟลชผ่าน Wi-Fi ในวง LAN ด้วย PlatformIO (espota · รหัสจาก ota.local.ini → -DOTA_PASS) · ไม่ตั้งรหัส = ปิด
 *  เรียกซ้ำได้ ทำงานครั้งแรกที่ต่อ Wi-Fi ได้ · hostname เช่น "mailbox-000003" */
void linkLanOtaStart(const String &hostname);
/** true ระหว่างกำลังรับเฟิร์มแวร์ทาง LAN — ลูปหลักควรหยุดคุยกับเซิร์ฟเวอร์ */
bool linkLanOtaBusy();
/** หยุดรับแฟลชผ่าน LAN (ปิด ArduinoOTA + งานตื่นทุก 20 ms ที่กินไฟ) — ภาคสนามเปิดแค่ช่วงแรกหลังเปิดเครื่อง · เรียกซ้ำได้ */
void linkLanOtaStop();

// ── ระดับล่าง (ปกติไม่ต้องใช้ — ไว้ทดสอบ/เพิ่ม endpoint) ─────────────────────────
struct LinkResponse
{
  int status = 0; // 0 = ต่อไม่ได้ / timeout
  String body;    // JSON (ว่างได้ เช่น 204)
  uint32_t serverTime = 0;
};
/** method "GET"/"POST" · suffix เช่น "/v1/box/boot" · body "" สำหรับ GET · เซ็น + ใส่ header ให้ */
LinkResponse linkRequest(const char *method, const String &suffix, const String &body, uint32_t timeoutMs = 15000);

String sha256Hex(const String &data);
String linkSign(const String &secret, const char *method, const String &path, uint32_t ts, const String &nonce, const String &body);
String linkNonce();
/** เทียบลายเซ็นกับค่าตัวอย่างในโปรโตคอล §1.1 · true = สูตรถูก */
bool linkSelfTest(bool verbose);
