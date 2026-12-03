#!/usr/bin/env bash
# deploy hub (Docker Compose + dev-mock) จาก image ที่ CI build ไว้ใน GHCR — ไม่ต้อง git clone / build บนเครื่อง
#
#   bash deploy-hub.sh <tag>          เช่น v0.1.1 หรือ sha-abcdef123456
#   OWNER=aunopsjp COMPOSE=/home/bank/projects/smmb/deploy/docker-compose.hub.yml bash deploy-hub.sh v0.1.1
#
# ทำอะไร: สำรอง compose → เปลี่ยนบรรทัด image ของ backend/frontend เป็น GHCR tag ที่ระบุ
#          → docker compose pull + up -d (ข้อมูล mock/state/env เป็น bind mount ไม่ถูกแตะ)
#          → รอ health ของ backend → ไม่ผ่านให้คืน compose เดิม (image เดิมยังอยู่ในเครื่อง)
# image เป็น private → ต้อง `docker login ghcr.io` ด้วย PAT (read:packages) ครั้งเดียว
set -euo pipefail

TAG="${1:?usage: deploy-hub.sh <tag>}"
OWNER="${OWNER:-aunopsjp}"
COMPOSE="${COMPOSE:-/home/bank/projects/smmb/deploy/docker-compose.hub.yml}"
EDGE="${EDGE:-smmb-edge-proxy-1}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-90}"
DATA_DIR="${DATA_DIR:-/home/bank/data/smmb}"
BACKUP_DIR="${BACKUP_DIR:-/home/bank/backups/smmb}"
BE="ghcr.io/$OWNER/smmb-backend:$TAG"
FE="ghcr.io/$OWNER/smmb-frontend:$TAG"
log() { printf '\n==> %s\n' "$*"; }

[ -f "$COMPOSE" ] || { echo "ไม่พบ $COMPOSE" >&2; exit 2; }
BACKUP="$COMPOSE.prev-$(date +%Y%m%d-%H%M%S)"
dc() { docker compose -f "$COMPOSE" "$@"; }

log "pull $TAG"
docker pull "$BE"
docker pull "$FE"

log "backup compose -> $BACKUP"
cp -a "$COMPOSE" "$BACKUP"

log "point compose at $TAG"
sed -i -E \
  -e "s#^([[:space:]]*image:[[:space:]]*)(ghcr\.io/[^/]+/)?smmb-backend:.*#\1$BE#" \
  -e "s#^([[:space:]]*image:[[:space:]]*)(ghcr\.io/[^/]+/)?smmb-frontend:.*#\1$FE#" \
  "$COMPOSE"
grep -E '^\s*image:' "$COMPOSE"

rollback() {
  log "ROLLBACK compose (ข้อมูลที่ migrate แล้วไม่ย้อนเอง ถ้า backend เดิมไม่ขึ้น ให้แตก ${DATA_BAK:-ไฟล์สำรอง} กลับ)"
  cp -a "$BACKUP" "$COMPOSE"
  dc up -d || true
}

log "backup mock data (หยุด backend ชั่วครู่ เพื่อให้ไฟล์ PGlite นิ่ง)"
mkdir -p "$BACKUP_DIR"
DATA_BAK="$BACKUP_DIR/data-before-$TAG-$(date +%Y%m%d-%H%M%S).tar.gz"
dc stop backend
tar -C "$DATA_DIR" -czf "$DATA_BAK" app state
echo "สำรองแล้ว: $DATA_BAK (migration ใหม่ที่ apply แล้วไม่ย้อนเอง — ถ้าต้องย้อนข้อมูลให้แตกไฟล์นี้กลับ)"

log "up -d"
dc up -d backend frontend edge-proxy || { rollback; exit 1; }

# container ใหม่ได้ IP ใหม่ แต่ nginx ของ edge resolve ชื่อ upstream ครั้งเดียวตอนเริ่ม → ไม่ restart จะ 502
log "restart $EDGE (ให้ resolve IP ใหม่)"
docker restart "$EDGE" >/dev/null || { rollback; exit 1; }

log "wait backend health"
for i in $(seq 1 "$HEALTH_TIMEOUT"); do
  if docker exec "$EDGE" wget -qO- http://smmb-backend:3000/api/health 2>/dev/null | grep -qE '"status":"(ok|degraded)"' && docker exec "$EDGE" wget -q -O /dev/null http://127.0.0.1:8080/smmb/ 2>/dev/null; then
    log "health OK after ${i}s — running $TAG"
    exit 0
  fi
  sleep 1
done
echo "health check failed after ${HEALTH_TIMEOUT}s" >&2
rollback
exit 1
