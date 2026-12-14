#!/usr/bin/env bash
set -euo pipefail
umask 077

# แจ้งข้อผิดพลาดโดยไม่ส่งรายละเอียดหรือข้อมูลส่วนบุคคล
failure() {
  if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
    curl -fsS --max-time 10 -H 'Content-Type: application/json' \
      -d '{"text":"SMMB backup failed"}' "$ALERT_WEBHOOK_URL" >/dev/null || true
  fi
  exit 1
}
trap failure ERR

case "${1:-}" in
  --restore-check) echo "ดูขั้นตอนซ้อมกู้คืนใน deploy/backup/README.md"; exit 0 ;;
  --dry-run) echo 'DRY RUN: flock; pg_dump -Fc | age; tar .env/keys | age; rclone copy daily [weekly/monthly]; rclone delete --min-age'; exit 0 ;;
  "") ;;
  *) echo "unknown option" >&2; exit 2 ;;
esac
[[ $# -le 1 ]] || exit 2

# ตรวจค่าที่จำเป็นและกันงานซ้อนบนเครื่องเดียวกัน
: "${BACKUP_DIR:?}" "${BACKUP_AGE_RECIPIENT:?}" "${RCLONE_REMOTE:?}" "${APP_DIR:?}"
if [[ -z "${DATABASE_URL:-}" ]]; then
  : "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}"
fi
mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.backup.lock"
flock -n 9
stamp="$(date +%Y%m%d-%H%M)"
work="$(mktemp -d "$BACKUP_DIR/.work.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
db="$work/smmb-db-$stamp.dump.age"
secrets="$work/smmb-secrets-$stamp.tar.gz.age"

# เข้ารหัสระหว่างสร้าง ไม่เขียน dump หรือ tar ที่ไม่เข้ารหัสลงดิสก์
if [[ -n "${DATABASE_URL:-}" ]]; then
  pg_dump --format=custom --dbname="$DATABASE_URL" | age -r "$BACKUP_AGE_RECIPIENT" > "$db"
else
  pg_dump --format=custom | age -r "$BACKUP_AGE_RECIPIENT" > "$db"
fi
[[ -f "$APP_DIR/.env" ]]
if [[ -n "${SIGNING_KEYS_DIR:-}" ]]; then
  [[ -d "$SIGNING_KEYS_DIR" ]]
  tar -czf - -C "$APP_DIR" .env -C "$(dirname "$SIGNING_KEYS_DIR")" "$(basename "$SIGNING_KEYS_DIR")" | age -r "$BACKUP_AGE_RECIPIENT" > "$secrets"
else
  tar -czf - -C "$APP_DIR" .env | age -r "$BACKUP_AGE_RECIPIENT" > "$secrets"
fi

# ส่งสำเนานอกเครื่องก่อนลบไฟล์ที่เกินระยะเก็บ
rclone copy "$work" "$RCLONE_REMOTE/daily/"
if [[ "$(date +%u)" == 7 ]]; then rclone copy "$work" "$RCLONE_REMOTE/weekly/"; fi
if [[ "$(date +%d)" == 01 ]]; then rclone copy "$work" "$RCLONE_REMOTE/monthly/"; fi
rclone delete "$RCLONE_REMOTE/daily/" --min-age 14d
rclone delete "$RCLONE_REMOTE/weekly/" --min-age 56d
rclone delete "$RCLONE_REMOTE/monthly/" --min-age 6M
