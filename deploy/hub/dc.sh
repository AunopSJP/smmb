#!/usr/bin/env bash
# docker compose ของ hub แบบ PostgreSQL จริง — ใช้ตัวนี้แทน docker compose ทุกครั้ง
#   bash deploy/hub/dc.sh ps | build | up -d | logs ...
# ถ้าสั่งด้วย docker-compose.hub.yml ไฟล์เดียว backend จะกลับไปเป็นโหมด mock
set -euo pipefail
DEPLOY="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# แท็ก image = commit ที่ checkout อยู่
export SMMB_TAG="${SMMB_TAG:-$(git -C "$DEPLOY" rev-parse --short HEAD)}"
exec docker compose -f "$DEPLOY/docker-compose.hub.yml" -f "$DEPLOY/hub/docker-compose.pg.yml" "$@"
