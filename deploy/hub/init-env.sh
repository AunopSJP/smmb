#!/usr/bin/env bash
# สร้าง postgres.env + prod.env ของ hub ครั้งเดียว (รหัส Postgres + VAPID + คีย์ที่ยังขาด) — ไม่พิมพ์ค่าลับออกจอ
#   bash deploy/hub/init-env.sh you@example.com     (อีเมลติดต่อของ Web Push — ผู้ให้บริการ push เห็น)
set -euo pipefail
umask 077
MAIL="${1:?usage: init-env.sh <อีเมลติดต่อ>}"
CONFIG="${SMMB_CONFIG_DIR:-/home/bank/config/smmb}"
DATA="${SMMB_DATA_DIR:-/home/bank/data/smmb}"
OLD="$CONFIG/smmb.env"
OUT="$CONFIG/prod.env"
PG_OUT="$CONFIG/postgres.env"   # แยกไฟล์ เพื่อไม่ให้ container ฐานข้อมูลเห็นคีย์ลายเซ็น
VAPID="$DATA/state/vapid.json"

[[ "$MAIL" == *@*.* ]] || { echo "อีเมลไม่ถูกรูปแบบ" >&2; exit 2; }
[ -r "$OLD" ] || { echo "อ่าน $OLD ไม่ได้" >&2; exit 1; }
for f in "$OUT" "$PG_OUT"; do
  [ ! -e "$f" ] || { echo "มี $f อยู่แล้ว — ไม่เขียนทับ (รหัส Postgres จะไม่ตรงกับฐานเดิม)" >&2; exit 1; }
done

has() { grep -qE "^$1=.+" "$OLD"; }
TMP="$(mktemp "$CONFIG/.prod.env.XXXXXX")"
trap 'rm -f "$TMP"' EXIT

PW="$(openssl rand -hex 24)"
printf 'DATABASE_URL=postgres://smmb:%s@smmb-postgres:5432/smmb\n' "$PW" >> "$TMP"
printf 'VAPID_SUBJECT=mailto:%s\n' "$MAIL" >> "$TMP"

for k in BOX_MASTER_KEY QR_SIGNING_KEY; do
  if has "$k"; then
    echo "$k: ใช้ค่าเดิม"
  else
    printf '%s=%s\n' "$k" "$(openssl rand -hex 32)" >> "$TMP"
    echo "$k: เดิมไม่ได้ตั้ง → สร้างใหม่"
    [ "$k" != BOX_MASTER_KEY ] || echo "  ⚠ ต้องเขียนรหัสลับลงบอร์ดใหม่ทุกตู้"
  fi
done

if has VAPID_PUBLIC_KEY && has VAPID_PRIVATE_KEY; then
  echo "VAPID: ใช้ค่าเดิมใน smmb.env"
else
  # โหมด mock เก็บคีย์ไว้ในไฟล์ — ไม่มี VAPID = แจ้งเตือนปิด และเจ้าหน้าที่จะใช้งานไม่ได้
  [ -r "$VAPID" ] || { echo "ไม่พบ VAPID ทั้งใน smmb.env และ $VAPID" >&2; exit 1; }
  pick() { tr -d ' \n' < "$VAPID" | sed -nE "s/.*\"$1\":\"([A-Za-z0-9_-]+)\".*/\1/p"; }
  PUB="$(pick publicKey)"; PRIV="$(pick privateKey)"
  [ -n "$PUB" ] && [ -n "$PRIV" ] || { echo "อ่านคีย์จาก $VAPID ไม่ได้" >&2; exit 1; }
  printf 'VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\n' "$PUB" "$PRIV" >> "$TMP"
  echo "VAPID: คัดลอกจากโหมด mock"
fi

printf 'POSTGRES_PASSWORD=%s\n' "$PW" > "$PG_OUT"
mv "$TMP" "$OUT"
trap - EXIT
echo "✓ สร้าง $OUT และ $PG_OUT แล้ว — เก็บสำเนาทั้งสองไฟล์กับ smmb.env ไว้ใน password manager"
