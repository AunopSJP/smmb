#!/bin/sh
# ชุด A (ทุกหน้า · th/default/light/normal · 11 ความกว้างรวมความกว้างขอบ breakpoint)
# 2 โปรเซสพร้อมกัน (ใช้หน่วยความจำน้อย) — แยกบทบาทกันเพื่อไม่ให้สองโปรเซสใช้บัญชีเดียวกัน
#   sh visual/run-tier-a.sh <out-dir> [web-url]
OUT="$1"; WEB="${2:-http://localhost:4212}"
W=390,599,600,700,701,768,1023,1024,1279,1280,1440
node visual/capture.mjs --out "$OUT" --web "$WEB" --widths $W --roles auth,rider,owner,head &
node visual/capture.mjs --out "$OUT" --web "$WEB" --widths $W --roles officer,admin &
wait
