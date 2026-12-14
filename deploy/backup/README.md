# สำรองข้อมูล D-27 / W-05 — 🟨 รอลงมือจริง

รอพี่ซีเนียร์อนุมัติเครื่องและคลาวด์ก่อนติดตั้งหรือถือว่าผ่าน DoD

1. ติดตั้ง `sudo apt install age rclone` (รวม `flock`, `curl`, `tar` ในเครื่อง) · **โหมด Docker (D-43) ไม่ต้องติดตั้ง `postgresql-client` บน host** เพราะใช้ `pg_dump` ใน container · เครื่องที่ Postgres อยู่นอก Docker ค่อยติดตั้ง `postgresql-client`
2. ตั้ง remote ด้วย `rclone config` ภายใต้บัญชี root ที่รัน cron; จำกัดสิทธิ์ bucket และทดสอบการเชื่อมต่อ เก็บ credentials อย่างปลอดภัย
3. สร้าง `/etc/smmb/backup.env` เป็น shell syntax ที่เชื่อถือได้ ตั้งเจ้าของ root และ `chmod 600`:

```bash
BACKUP_DIR=/var/backups/smmb
APP_DIR=/opt/smmb/backend
# D-43: host นี้ Postgres เป็น container → ใช้ pg_dump ใน container (ไม่ต้องติดตั้ง postgresql-client)
PG_CONTAINER=smmb-postgres-1
PGUSER=smmb
PGDATABASE=smmb
# .env ของ compose แยกจาก .env ของ backend — ใส่ในไฟล์สำรองด้วย
COMPOSE_ENV_FILE=/opt/smmb/deploy/.env
BACKUP_AGE_RECIPIENT='<age-public-key>'
RCLONE_REMOTE='r2:smmb-backup'
# SIGNING_KEYS_DIR=/path/to/signing-keys
# ALERT_WEBHOOK_URL='https://<webhook>'
```

ถ้าเป็นเครื่องที่ Postgres ออกนอก Docker ให้ลบ `PG_CONTAINER` แล้วใช้ `DATABASE_URL` หรือ `PGHOST/PGUSER/PGDATABASE` ตามเดิม อย่าใส่ค่าจริงใน repo เก็บ age **private identity นอกเซิร์ฟเวอร์** แยกจาก backup; public recipient เข้ารหัสอย่างเดียว กำหนด `SIGNING_KEYS_DIR` หากคีย์แยกจาก `.env` และกำหนด `APP_DIR` ให้ตรงที่มี `.env` จริง

4. ตรวจ `bash deploy/backup/smmb-backup.sh --dry-run` แล้วติดตั้ง `deploy/backup/smmb-backup.cron` เป็น `/etc/cron.d/smmb-backup` หลังปรับ path; ตรวจสิทธิ์ log และทดลองงานจริงหลังอนุมัติเท่านั้น

ฐานและ `.env`/คีย์เก็บเป็นไฟล์เข้ารหัสแยกกัน รายวัน 14 วัน รายสัปดาห์ 8 สัปดาห์ (อาทิตย์) รายเดือน 6 เดือน (วันที่ 1); retention ใช้อายุไฟล์ remote ต้องตรวจพฤติกรรม backend ของ rclone และช่วงเดือนจริงก่อนใช้ ลบเฉพาะ prefix backup ที่กำหนด คีย์หายทำให้ QR ที่พิมพ์ใช้ไม่ได้; master key หายต้องตั้งรหัสตู้ใหม่

## ซ้อม restore เดือนละครั้ง

ใช้เครื่องและฐานทดสอบแยกจาก production เท่านั้น:

```bash
rclone copy 'r2:smmb-backup/daily/' /secure/restore/
age -d -i /secure/age-identity.txt -o /secure/restore/db.dump /secure/restore/<ไฟล์>.dump.age
# บน host ที่ staging เป็น Docker (D-43): copy เข้า container แล้ว restore
docker cp /secure/restore/db.dump smmb-staging-postgres-1:/tmp/restore.dump
docker exec smmb-staging-postgres-1 pg_restore --clean --if-exists -U smmb -d smmb_staging /tmp/restore.dump
docker exec smmb-staging-postgres-1 psql -U smmb -d smmb_staging -c '\dt app.*'
docker exec smmb-staging-postgres-1 rm -f /tmp/restore.dump
```

ตรวจตารางสำคัญ เช่น `app.user_tb`, `app.box_tb`, `app.zone_tb` และข้อมูลที่จำเป็นโดยไม่เผยข้อมูลส่วนบุคคล; ตรวจไฟล์ secrets แยกด้วย `age -d` และ `tar -tzf` ในที่ปลอดภัย ลบไฟล์ plaintext หลังซ้อม จดวันที่ ขนาด และที่เก็บใน W-05 โดยห้ามจดค่าลับ การ restore อาจต้องเตรียม role/extension ให้ตรงต้นทางก่อน

**D-31:** migration ที่ลบข้อมูลต้องสำรองทันทีก่อนรันและตรวจว่าสำเร็จนอกเครื่อง ไม่ใช่รอ cron
