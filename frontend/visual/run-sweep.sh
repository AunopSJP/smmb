#!/bin/sh
# ตรวจโหมดอื่นทีละปัจจัย (OFAT) + หน้าพิมพ์ — baseline สลับกับ build ใหม่ทีละโหมด (สถานะเท่ากัน) · 2 โปรเซส
#   sh visual/run-sweep.sh <ชื่อชุดใหม่> [url-ใหม่]
NEW="${1:-m1}"; WEB="${2:-http://localhost:4213}"; BASE=http://localhost:4212
W=390,1024
run() { # out web extra-args...
  OUT="$1"; URL="$2"; shift 2
  node visual/capture.mjs --out "$OUT" --web "$URL" --widths $W --roles auth,rider,owner,head "$@" &
  node visual/capture.mjs --out "$OUT" --web "$URL" --widths $W --roles officer,admin "$@" &
  wait
}
for spec in "en|--langs en" "easy|--modes easy" "dark|--themes dark" "large|--sizes large" "xlarge|--sizes xlarge" "print|--media print"; do
  name="${spec%%|*}"; args="${spec#*|}"
  run ".visual/S-base-$name" "$BASE" $args
  run ".visual/S-$NEW-$name" "$WEB" $args
  echo "SPEC-DONE $name"
done
echo SWEEP-DONE
