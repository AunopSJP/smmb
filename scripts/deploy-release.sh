#!/usr/bin/env bash
# SMMB deploy จากชุด build สำเร็จรูป (ไม่ต้องมี git / ซอร์สบนเซิร์ฟเวอร์)
#
#   sudo -u smmb bash deploy-release.sh <ไฟล์.tar.gz | ไฟล์.tar.gz.age> [--migrate]
#   sudo -u smmb bash deploy-release.sh --tag v1.2.3 [--migrate]    # โหลดจาก GitHub Release ด้วย gh
#
# ไฟล์ .age ต้องมี AGE_IDENTITY=/path/ของ/คีย์ลับ (เก็บบนเซิร์ฟเวอร์เท่านั้น chmod 600)
# ต้องมีไฟล์ .sha256 อยู่ข้างไฟล์ชุด build (ตรวจก่อนแตก)
# โครงบนเซิร์ฟเวอร์ใช้ตามเดิม: $APP_DIR/backend (.env อยู่ที่นี่) และ $WEB_ROOT
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/smmb}"
WEB_ROOT="${WEB_ROOT:-/var/www/smmb}"
SERVICE="${SERVICE:-smmb-backend}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-45}"
REPO="${REPO:-}"                       # owner/repo สำหรับ --tag
AGE_IDENTITY="${AGE_IDENTITY:-}"
WEB_BACKUP="$APP_DIR/web.prev"
BE_BACKUP="$APP_DIR/backend.prev"
MIGRATE=0; TAG=""; FILE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --migrate) MIGRATE=1 ;;
    --tag) TAG="${2:?need tag}"; shift ;;
    -*) echo "unknown option: $1" >&2; exit 2 ;;
    *) FILE="$1" ;;
  esac
  shift
done
log() { printf '\n==> %s\n' "$*"; }

WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT

if [ -n "$TAG" ]; then
  [ -n "$REPO" ] || { echo "ตั้ง REPO=owner/repo ก่อน" >&2; exit 2; }
  log "download release $TAG"
  gh release download "$TAG" -R "$REPO" -p 'smmb-*' -D "$WORK"
  FILE="$(ls "$WORK"/smmb-*.tar.gz.age "$WORK"/smmb-*.tar.gz 2>/dev/null | head -n1)"
fi
[ -f "${FILE:-}" ] || { echo "ไม่พบไฟล์ชุด build" >&2; exit 2; }

log "verify sha256"
if [ -f "$FILE.sha256" ]; then
  (cd "$(dirname "$FILE")" && sha256sum -c "$(basename "$FILE").sha256")
else
  echo "ไม่มี $FILE.sha256 — ไม่ deploy ไฟล์ที่ตรวจไม่ได้" >&2; exit 1
fi

TAR="$FILE"
if [[ "$FILE" == *.age ]]; then
  [ -n "$AGE_IDENTITY" ] && [ -f "$AGE_IDENTITY" ] || { echo "ตั้ง AGE_IDENTITY=คีย์ลับ age" >&2; exit 2; }
  log "decrypt"
  TAR="$WORK/bundle.tar.gz"
  age -d -i "$AGE_IDENTITY" -o "$TAR" "$FILE"
fi

log "extract"
tar -xzf "$TAR" -C "$WORK"
SRC="$(find "$WORK" -maxdepth 1 -type d -name 'smmb-*' | head -n1)"
[ -f "$SRC/backend/dist/main.js" ] && [ -f "$SRC/web/index.html" ] || { echo "ชุด build ไม่ครบ" >&2; exit 1; }
NEW_MAIN="$(grep -oE 'main-[A-Z0-9]+\.js' "$SRC/web/index.html" | head -n1)"

# เก็บ release ก่อนหน้า 1 ชุด (เหมือน deploy.sh)
log "backup current release"
rm -rf "$WEB_BACKUP" "$BE_BACKUP"; mkdir -p "$WEB_BACKUP" "$BE_BACKUP"
[ -d "$WEB_ROOT" ] && rsync -a "$WEB_ROOT/" "$WEB_BACKUP/"
for p in dist sql package.json package-lock.json; do
  [ -e "$APP_DIR/backend/$p" ] && cp -a "$APP_DIR/backend/$p" "$BE_BACKUP/"
done

rollback() {
  log "ROLLBACK"
  rsync -a --delete "$WEB_BACKUP/" "$WEB_ROOT/" || true
  for p in dist sql; do rm -rf "$APP_DIR/backend/$p"; [ -e "$BE_BACKUP/$p" ] && cp -a "$BE_BACKUP/$p" "$APP_DIR/backend/"; done
  cp -a "$BE_BACKUP"/package*.json "$APP_DIR/backend/" 2>/dev/null || true
  systemctl restart "$SERVICE" || true
  systemctl reload nginx || true
}

log "install backend"
rm -rf "$APP_DIR/backend/dist" "$APP_DIR/backend/sql"
cp -a "$SRC/backend/dist" "$SRC/backend/sql" "$SRC/backend/package.json" "$SRC/backend/package-lock.json" "$APP_DIR/backend/"
(cd "$APP_DIR/backend" && npm ci --omit=dev) || { rollback; exit 1; }

if [ "$MIGRATE" = 1 ]; then
  log "run migrations (สำรองฐานข้อมูลก่อนแล้วหรือยัง?)"
  (cd "$APP_DIR/backend" && node --env-file=.env dist/db/migrate-cli.js) || { rollback; exit 1; }
fi

log "publish web -> $WEB_ROOT"
rsync -a --delete "$SRC/web/" "$WEB_ROOT/"
SERVED="$(grep -oE 'main-[A-Z0-9]+\.js' "$WEB_ROOT/index.html" | head -n1 || true)"
[ "$SERVED" = "$NEW_MAIN" ] || { echo "hash mismatch" >&2; rollback; exit 1; }

log "restart $SERVICE"
systemctl restart "$SERVICE"
for i in $(seq 1 "$HEALTH_TIMEOUT"); do
  if curl -fsS --max-time 3 "$HEALTH_URL" | grep -q '"status":"ok"'; then
    log "health OK after ${i}s — deployed $(cat "$SRC/COMMIT" 2>/dev/null || echo "$NEW_MAIN")"
    exit 0
  fi
  sleep 1
done
echo "health check failed after ${HEALTH_TIMEOUT}s" >&2
rollback
exit 1
