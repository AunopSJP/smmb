# hub: เปลี่ยนจากโหมด mock (PGlite) เป็น PostgreSQL จริง

> เขียน 14 ธ.ค. 2026 · ใช้กับเครื่องที่รัน `deploy/docker-compose.hub.yml` (ไฟล์นี้อยู่บนเซิร์ฟเวอร์เท่านั้น ไม่อยู่ใน git)
> เริ่มจากฐานเปล่า เพราะข้อมูลเดิมเป็นข้อมูลทดสอบ (ผู้ใช้ยืนยัน 14 ธ.ค.) · ทดสอบใน Docker จำลองแล้ว ยังไม่ได้รันบน hub จริง

| ไฟล์ | หน้าที่ |
|---|---|
| `docker-compose.pg.yml` | ทับไฟล์เดิม: เพิ่ม Postgres (ไม่เปิดพอร์ต) · backend เป็น production · เลิกใช้ mockdb |
| `backend.Dockerfile` | build backend บนเซิร์ฟเวอร์จากโค้ดที่ pull มา |
| `dc.sh` | ใช้แทน `docker compose` **ทุกครั้ง** — สั่งด้วยไฟล์เดิมไฟล์เดียว backend จะกลับเป็น mock |
| `init-env.sh` | สร้าง `prod.env` + `postgres.env` ครั้งเดียว ไม่พิมพ์ค่าลับ |
| `backup.sh` | ฐาน + ไฟล์ env → เข้ารหัส `age` → R2 (แบบ `deploy/backup/` แต่เรียกผ่าน container) |

คำสั่งทั้งหมดรันที่ `~/projects/smmb` · ทำนอกเวลาตรวจ · **ห้าม `git clean`** (ลบ compose และ Dockerfile ที่อยู่นอก git)

## 1. เตรียม (เว็บยังใช้ได้ตามปกติ)

```bash
docker compose version          # ต้อง 2.24.4 ขึ้นไป
git status -sb && git log -1 --oneline
ls frontend/Dockerfile frontend/nginx.conf deploy/docker-compose.hub.yml deploy/nginx-hub.conf
```

ไฟล์ต้องครบทั้งสี่ และไม่มีไฟล์ที่แก้ค้าง (`M`) แล้วจึงดึงโค้ดและ build

```bash
git fetch && git switch main && git pull --ff-only
bash deploy/hub/init-env.sh <อีเมลติดต่อจริง>
bash deploy/hub/dc.sh build backend frontend
```

`BOX_MASTER_KEY: สร้างใหม่` = ต้องเขียนรหัสลับลงบอร์ดใหม่ทุกตู้

## 2. สร้างฐานและแอดมิน (เว็บยังใช้ได้ตามปกติ)

```bash
bash deploy/hub/dc.sh up -d postgres
bash deploy/hub/dc.sh run --rm backend node dist/db/migrate-cli.js
bash deploy/hub/dc.sh run --rm backend node dist/db/create-admin-cli.js <เบอร์> "<ชื่อ>"
```

คำสั่งสุดท้ายแสดงรหัสชั่วคราว รหัสตั้ง passkey (24 ชม.) และรหัสกู้คืน **ครั้งเดียว** — เก็บใน password manager

## 3. สลับ (เว็บหลุดช่วงสั้น ๆ)

```bash
docker stop smmb-backend
sudo tar -C /home/bank/data/smmb -czf /home/bank/backups/smmb/mock-before-pg.tar.gz app state
bash deploy/hub/dc.sh up -d
docker restart smmb-edge-proxy-1   # nginx จำ IP เก่าของ container ที่ถูกสร้างใหม่
```

## 4. ตรวจ

```bash
bash deploy/hub/dc.sh ps
docker exec smmb-backend printenv NODE_ENV          # production
docker logs smmb-backend 2>&1 | grep -E 'WARN|ERROR'
```

- `https://<โดเมน>/smmb-api/api/health` → `status: ok` ครบสามบริการ
- แอดมินตั้ง passkey แล้วล็อกอินได้ · เจ้าหน้าที่เปิดแจ้งเตือนแล้วได้รับจริง
- ลงทะเบียนตู้ → พิมพ์ QR ใหม่ → ทดสอบปลุกตู้
- IP ที่บันทึกต้องเป็น IP จริงของเครื่องที่ยิง (`TRUST_PROXY=3`):
  `docker exec smmb-postgres psql -U smmb -d smmb -c "select ip, reason, created_date from app.box_auth_log_tb order by created_date desc limit 3"`

## ย้อนกลับเป็นโหมด mock

```bash
docker compose -f deploy/docker-compose.hub.yml up -d
docker restart smmb-edge-proxy-1
```

ข้อมูลใน Postgres ยังอยู่ที่ `/home/bank/data/smmb/postgres` · image เดิมยังอยู่ (ห้าม `docker image prune -a` จนกว่าจะมั่นใจ)

## 5. สำรองขึ้น R2 ทุกวัน (D-27)

> รอพี่ซีเนียร์โอเคที่เก็บบนคลาวด์ก่อน (`docs/REBUILD_PLAN.md` R1-A1) · **ห้ามตั้ง lifecycle ลบไฟล์ใน bucket** เพราะสคริปต์ลบเองตามรอบ 14 วัน / 8 สัปดาห์ / 6 เดือน

```bash
sudo apt install -y age rclone
sudo install -m 700 deploy/hub/backup.sh /usr/local/bin/smmb-backup
echo 'AGE_PUB=age1...' | sudo tee /etc/smmb-backup.conf      # กุญแจสาธารณะเท่านั้น
sudo /usr/local/bin/smmb-backup && sudo rclone ls r2:smmb-backup
echo '10 3 * * * root /usr/local/bin/smmb-backup' | sudo tee /etc/cron.d/smmb-backup
```

ต้องตั้ง remote `r2` ใน `/root/.config/rclone/rclone.conf` ก่อน · กุญแจส่วนตัวของ `age` **ห้ามอยู่บนเซิร์ฟเวอร์**

ซ้อมกู้คืน (ใช้ไฟล์ `smmb-db-*` จาก `daily/` · ถอดรหัสบนเครื่องที่มีกุญแจ แล้วนำ `test.dump` ไปที่เซิร์ฟเวอร์):

```bash
docker exec smmb-postgres createdb -U smmb smmb_restore_test
docker exec -i smmb-postgres pg_restore -U smmb -d smmb_restore_test --exit-on-error < test.dump
docker exec smmb-postgres psql -U smmb -d smmb_restore_test -c "select count(*) from app.user_tb"
docker exec smmb-postgres dropdb -U smmb smmb_restore_test && rm test.dump
```

## อัปเดตเวอร์ชันครั้งถัดไป

```bash
sudo /usr/local/bin/smmb-backup
git pull --ff-only
bash deploy/hub/dc.sh build backend frontend
bash deploy/hub/dc.sh run --rm backend node dist/db/migrate-cli.js
bash deploy/hub/dc.sh up -d && docker restart smmb-edge-proxy-1
```
