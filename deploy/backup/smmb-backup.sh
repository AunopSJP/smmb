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
  --dry-run)
    mode='host'
    [[ -n "${PG_CONTAINER:-}" ]] && mode="docker:${PG_CONTAINER}"
    echo 'DRY RUN: flock; dump database (docker exec pg_dump หรือ host pg_dump) | age; tar .env/keys | age; rclone copy daily [weekly/monthly]; rclone delete --min-age'
    echo "  database mode: ${mode}"
    echo "  database: ${PGDATABASE:-<จาก DATABASE_URL>}"
    exit 0 ;;
  "") ;;
  *) echo "unknown option" >&2; exit 2 ;;
esac
[[ $# -le 1 ]] || exit 2

# ตรวจค่าที่จำเป็นและกันงานซ้อนบนเครื่องเดียวกัน
: "${BACKUP_DIR:?}" "${BACKUP_AGE_RECIPIENT:?}" "${RCLONE_REMOTE:?}" "${APP_DIR:?}"
if [[ -z "${PG_CONTAINER:-}" && -z "${DATABASE_URL:-}" ]]; then
  : "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}"
fi
if [[ -n "${PG_CONTAINER:-}" ]]; then
  : "${PGUSER:?}" "${PGDATABASE:?}"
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
# D-43: บน host ที่ Postgres เป็น container ให้ตั้ง PG_CONTAINER (เช่น smmb-postgres-1)
# แล้วใช้ pg_dump ใน container ผ่าน Unix socket — ไม่ต้องมี postgresql-client บน host
if [[ -n "${PG_CONTAINER:-}" ]]; then
  docker exec "$PG_CONTAINER" pg_dump -U "$PGUSER" -d "$PGDATABASE" --format=custom \
    | age -r "$BACKUP_AGE_RECIPIENT" > "$db"
elif [[ -n "${DATABASE_URL:-}" ]]; then
  pg_dump --format=custom --dbname="$DATABASE_URL" | age -r "$BACKUP_AGE_RECIPIENT" > "$db"
else
  pg_dump --format=custom | age -r "$BACKUP_AGE_RECIPIENT" > "$db"
fi

# .env ของ backend + .env ของ compose (ถ้าแยกไฟล์) + คีย์ลายเซ็น (ถ้ามี)
tar_args=(-C "$APP_DIR" .env)
[[ -f "$APP_DIR/.env" ]]
if [[ -n "${COMPOSE_ENV_FILE:-}" ]]; then
  [[ -f "$COMPOSE_ENV_FILE" ]]
  tar_args+=(-C "$(dirname "$COMPOSE_ENV_FILE")" "$(basename "$COMPOSE_ENV_FILE")")
fi
if [[ -n "${SIGNING_KEYS_DIR:-}" ]]; then
  [[ -d "$SIGNING_KEYS_DIR" ]]
  tar_args+=(-C "$(dirname "$SIGNING_KEYS_DIR")" "$(basename "$SIGNING_KEYS_DIR")")
fi
tar -czf - "${tar_args[@]}" | age -r "$BACKUP_AGE_RECIPIENT" > "$secrets"

# ส่งสำเนานอกเครื่องก่อนลบไฟล์ที่เกินระยะเก็บ
rclone copy "$work" "$RCLONE_REMOTE/daily/"
if [[ "$(date +%u)" == 7 ]]; then rclone copy "$work" "$RCLONE_REMOTE/weekly/"; fi
if [[ "$(date +%d)" == 01 ]]; then rclone copy "$work" "$RCLONE_REMOTE/monthly/"; fi
rclone delete "$RCLONE_REMOTE/daily/" --min-age 14d
rclone delete "$RCLONE_REMOTE/weekly/" --min-age 56d
rclone delete "$RCLONE_REMOTE/monthly/" --min-age 6M
