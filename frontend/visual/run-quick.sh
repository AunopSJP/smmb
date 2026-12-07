#!/bin/sh
# ตรวจเร็ว: ทุกหน้า th/default/light/normal ที่ 390 + 1024 · 2 โปรเซส
#   sh visual/run-quick.sh <out-dir> <url>
OUT="$1"; WEB="${2:-http://localhost:4213}"; W=390,1024
node visual/capture.mjs --out "$OUT" --web "$WEB" --widths $W --roles auth,rider,owner,head &
node visual/capture.mjs --out "$OUT" --web "$WEB" --widths $W --roles officer,admin &
wait
echo QUICK-DONE
