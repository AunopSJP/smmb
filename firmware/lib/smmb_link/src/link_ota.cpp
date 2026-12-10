// แฟลชผ่าน Wi-Fi ในวง LAN (ArduinoOTA / espota จาก PlatformIO) — ใช้ตอนพัฒนา · ตู้ภาคสนามใช้ OTA จากเซิร์ฟเวอร์ (link_http.cpp)
#include <ArduinoOTA.h>
#include <Preferences.h>
#include <esp_ota_ops.h>
#include <WiFi.h>

#include "SmmbLink.h"

#ifndef OTA_PASS
#define OTA_PASS ""
#endif

static volatile bool busy = false;
static bool started = false;
static volatile bool stopRequested = false;

// long-poll ถือสายได้นานกว่า 10 วิ (เวลารอคำเชิญของ espota) → รับ OTA ในงานแยก ไม่ผูกกับลูปหลัก
static void otaTask(void *)
{
  for (;;)
  {
    if (stopRequested && !busy)
    {
      ArduinoOTA.end(); // ปิดพอร์ต/mDNS แล้วจบงานนี้ (ไม่ตื่นทุก 20 ms อีก)
      started = false;
      stopRequested = false;
      vTaskDelete(nullptr);
    }
    ArduinoOTA.handle();
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}

void linkLanOtaStart(const String &hostname)
{
  if (started || sizeof(OTA_PASS) <= 1 || WiFi.status() != WL_CONNECTED)
    return;
  String host = hostname;
  host.toLowerCase();
  ArduinoOTA.setHostname(host.c_str());
  ArduinoOTA.setPassword(OTA_PASS);
  ArduinoOTA.onStart([]()
                     {
    busy = true;
    Serial.println("[ota] start"); });
  ArduinoOTA.onEnd([]()
                   { Serial.println("\n[ota] done — rebooting"); });
  ArduinoOTA.onProgress([](unsigned int done, unsigned int total)
                        {
    static uint8_t last = 255;
    uint8_t pct = total ? done * 100 / total : 0;
    if (pct / 10 != last / 10) Serial.printf("[ota] %u%%\n", pct);
    last = pct; });
  ArduinoOTA.onError([](ota_error_t e)
                     {
    busy = false;
    Serial.printf("[ota] error %u\n", (unsigned)e); });
  ArduinoOTA.begin();
  xTaskCreate(otaTask, "ota", 4096, nullptr, 1, nullptr);
  started = true;
  Serial.printf("[ota] ready · host %s.local · IP %s\n", host.c_str(), WiFi.localIP().toString().c_str());
}

bool linkLanOtaBusy() { return busy; }

void linkLanOtaStop()
{
  if (started)
    stopRequested = true; // งาน otaTask ปิดตัวเองในรอบถัดไป
}

// ── ย้อนกลับเฟิร์มแวร์อัตโนมัติ ──────────────────────────────────────────────
// ทำในแอปเอง ไม่พึ่ง bootloader ของบอร์ด (ตู้ที่ปิดผนึกแล้วเปลี่ยน bootloader ไม่ได้)
// จำใน NVS: "ok" = รุ่นล่าสุดที่เคยต่อเซิร์ฟเวอร์สำเร็จ · "try"/"n" = รุ่นที่กำลังลองและบูตมาแล้วกี่ครั้ง
// ข้อจำกัด: ถ้าพังก่อนถึง linkOtaGuardBegin() จะย้อนกลับไม่ได้ — จึงต้องเรียกต้น setup()
static const uint8_t GUARD_MAX_BOOTS = 3;
static const uint32_t GUARD_TIMEOUT_MS = 10UL * 60UL * 1000UL;
static volatile bool guardPending = false;
static const char *guardFw = "";

static void guardRollback(const char *why)
{
  // มี 2 ช่อง OTA: ช่อง "ถัดไป" คือช่องที่เก็บรุ่นก่อนหน้า · set_boot_partition ตรวจภาพในช่องก่อน ช่องว่าง/เสียจะไม่สลับ
  const esp_partition_t *previous = esp_ota_get_next_update_partition(nullptr);
  if (previous && esp_ota_set_boot_partition(previous) == ESP_OK)
  {
    Serial.printf("[ota] %s never reached the server (%s) — rolling back\n", guardFw, why);
    Serial.flush();
    esp_restart();
  }
  Serial.println("[ota] rollback not possible (no valid previous firmware)");
}

// งานแยก: ทำงานได้แม้ setup()/loop() ค้างอยู่ในโหมดตั้งค่าหรือวนต่อ Wi-Fi
static void guardTask(void *)
{
  vTaskDelay(pdMS_TO_TICKS(GUARD_TIMEOUT_MS));
  if (guardPending)
    guardRollback("10 minutes");
  vTaskDelete(nullptr);
}

void linkOtaGuardBegin(const char *fwVersion)
{
  guardFw = fwVersion;
  Preferences p;
  // เฝ้าเฉพาะรุ่นที่ลงผ่าน OTA จากเซิร์ฟเวอร์ ("otatry" เขียนโดย handleCommand) — แฟลชสาย/LAN มีคนอยู่หน้าเครื่อง ไม่ต้องย้อนเอง
  p.begin("smmb", false);
  const bool fromServer = p.getString("otatry", "") == fwVersion;
  p.end();
  if (!fromServer)
    return;
  p.begin("otaguard", false);
  if (p.getString("ok", "") == fwVersion)
  {
    p.end();
    return;
  }
  const uint8_t boots = (p.getString("try", "") == fwVersion ? p.getUChar("n", 0) : 0) + 1;
  p.putString("try", fwVersion);
  p.putUChar("n", boots);
  p.end();
  guardPending = true;
  Serial.printf("[ota] %s not confirmed yet · boot %u/%u\n", fwVersion, boots, GUARD_MAX_BOOTS);
  if (boots > GUARD_MAX_BOOTS)
    guardRollback("too many boots");
  xTaskCreate(guardTask, "otaguard", 8192, nullptr, 1, nullptr);
}

void linkOtaGuardConfirm()
{
  if (!guardPending)
    return;
  guardPending = false;
  Preferences p;
  p.begin("otaguard", false);
  p.putString("ok", guardFw);
  p.end();
  Serial.printf("[ota] %s confirmed\n", guardFw);
}
