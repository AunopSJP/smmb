# สำรองข้อมูล D-27 / W-05 — 🟨 รอลงมือจริง

รอพี่ซีเนียร์อนุมัติเครื่องและคลาวด์ก่อนติดตั้งหรือถือว่าผ่าน DoD

1. ติดตั้ง `sudo apt install age rclone postgresql-client` (รวม `flock`, `curl`, `tar` ในเครื่อง)
2. ตั้ง remote ด้วย `rclone config` ภายใต้บัญชี root ที่รัน cron; จำกัดสิทธิ์ bucket และทดสอบการเชื่อมต่อ เก็บ credentials อย่างปลอดภัย
3. สร้าง `/etc/smmb/backup.env` เป็น shell syntax ที่เชื่อถือได้ ตั้งเจ้าของ root และ `chmod 600`:

```bash
BACKUP_DIR=/var/backups/smmb
APP_DIR=/opt/smmb/backend
DATABASE_URL='postgres://<user>:<password>@127.0.0.1:5432/<database>'
BACKUP_AGE_RECIPIENT='<age-public-key>'
RCLONE_REMOTE='r2:smmb-backup'
# SIGNING_KEYS_DIR=/path/to/signing-keys
# ALERT_WEBHOOK_URL='https://<webhook>'
```

หรือตั้ง `PGHOST`, `PGUSER`, `PGDATABASE` และใช้ `PGPASSFILE` ที่สิทธิ์เหมาะสมแทน `DATABASE_URL` อย่าใส่ค่าจริงใน repo เก็บ age **private identity นอกเซิร์ฟเวอร์** แยกจาก backup; public recipient เข้ารหัสอย่างเดียว กำหนด `SIGNING_KEYS_DIR` หากคีย์แยกจาก `.env` และกำหนด `APP_DIR` ให้ตรงที่มี `.env` จริง

4. ตรวจ `bash deploy/backup/smmb-backup.sh --dry-run` แล้วติดตั้ง `deploy/backup/smmb-backup.cron` เป็น `/etc/cron.d/smmb-backup` หลังปรับ path; ตรวจสิทธิ์ log และทดลองงานจริงหลังอนุมัติเท่านั้น

ฐานและ `.env`/คีย์เก็บเป็นไฟล์เข้ารหัสแยกกัน รายวัน 14 วัน รายสัปดาห์ 8 สัปดาห์ (อาทิตย์) รายเดือน 6 เดือน (วันที่ 1); retention ใช้อายุไฟล์ remote ต้องตรวจพฤติกรรม backend ของ rclone และช่วงเดือนจริงก่อนใช้ ลบเฉพาะ prefix backup ที่กำหนด คีย์หายทำให้ QR ที่พิมพ์ใช้ไม่ได้; master key หายต้องตั้งรหัสตู้ใหม่

## ซ้อม restore เดือนละครั้ง

ใช้เครื่องและฐานทดสอบแยกจาก production เท่านั้น:

```bash
rclone copy 'r2:smmb-backup/daily/' /secure/restore/
age -d -i /secure/age-identity.txt -o /secure/restore/db.dump /secure/restore/<ไฟล์>.dump.age
pg_restore --clean --if-exists -d smmb_staging /secure/restore/db.dump
psql -d smmb_staging -c '\dt app.*'
```

ตรวจตารางสำคัญ เช่น `app.user_tb`, `app.box_tb`, `app.zone_tb` และข้อมูลที่จำเป็นโดยไม่เผยข้อมูลส่วนบุคคล; ตรวจไฟล์ secrets แยกด้วย `age -d` และ `tar -tzf` ในที่ปลอดภัย ลบไฟล์ plaintext หลังซ้อม จดวันที่ ขนาด และที่เก็บใน W-05 โดยห้ามจดค่าลับ การ restore อาจต้องเตรียม role/extension ให้ตรงต้นทางก่อน

**D-31:** migration ที่ลบข้อมูลต้องสำรองทันทีก่อนรันและตรวจว่าสำเร็จนอกเครื่อง ไม่ใช่รอ cron
