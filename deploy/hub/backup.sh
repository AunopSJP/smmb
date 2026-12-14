#!/usr/bin/env bash
# สำรอง hub ตาม D-27: ฐานข้อมูล + ไฟล์ env/คีย์ → เข้ารหัสด้วย age → คลาวด์ (รายวัน 14 วัน · สัปดาห์ 8 · เดือน 6)
# ต่างจาก deploy/backup/smmb-backup.sh ตรงที่เรียก pg_dump ใน container (hub ไม่เปิดพอร์ต Postgres และไม่มี pg_dump บนเครื่อง)
# ต้องมี /etc/smmb-backup.conf:  AGE_PUB=age1...   และ rclone remote (ค่าเริ่มต้น r2:smmb-backup)
set -euo pipefail
umask 077
. "${BACKUP_CONF:-/etc/smmb-backup.conf}"
: "${AGE_PUB:?ตั้ง AGE_PUB ใน smmb-backup.conf}"
DIR="${BACKUP_DIR:-/var/backups/smmb}"
REMOTE="${BACKUP_REMOTE:-r2:smmb-backup}"
CONFIG="${SMMB_CONFIG_DIR:-/home/bank/config/smmb}"

mkdir -p "$DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d "$DIR/.work.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
docker exec smmb-postgres pg_dump -U smmb -Fc smmb | age -r "$AGE_PUB" -o "$WORK/smmb-db-$STAMP.dump.age"
# คีย์หาย = QR ที่พิมพ์ใช้ไม่ได้ และต้องเขียนบอร์ดใหม่ → สำรองแยกไฟล์
tar -czf - -C "$CONFIG" smmb.env prod.env postgres.env | age -r "$AGE_PUB" -o "$WORK/smmb-env-$STAMP.tar.gz.age"

rclone copy "$WORK" "$REMOTE/daily/"
[ "$(date +%u)" != 7 ] || rclone copy "$WORK" "$REMOTE/weekly/"
[ "$(date +%d)" != 01 ] || rclone copy "$WORK" "$REMOTE/monthly/"
mv "$WORK"/*.age "$DIR/"

# ลบของเก่าหลังส่งขึ้นคลาวด์สำเร็จเท่านั้น
find "$DIR" -maxdepth 1 -name 'smmb-*.age' -mtime +14 -delete
rclone mkdir "$REMOTE/weekly"; rclone mkdir "$REMOTE/monthly"
rclone delete "$REMOTE/daily/" --min-age 14d
rclone delete "$REMOTE/weekly/" --min-age 56d
rclone delete "$REMOTE/monthly/" --min-age 6M
echo "✓ สำรอง $STAMP แล้ว ($(du -ch "$DIR"/smmb-*-"$STAMP".*.age | tail -1 | cut -f1)) → $REMOTE"
