#!/bin/sh
# ส่วนที่เหลือของ sweep (xlarge + print) แบบโปรเซสเดียว — ใช้หน่วยความจำน้อยที่สุด
BASE=http://localhost:4212; WEB=http://localhost:4213; W=390,1024
for spec in "xlarge|--sizes xlarge" "print|--media print"; do
  name="${spec%%|*}"; args="${spec#*|}"
  node visual/capture.mjs --out ".visual/S-base-$name" --web $BASE --widths $W $args
  node visual/capture.mjs --out ".visual/S-m1-$name" --web $WEB --widths $W $args
  echo "SPEC-DONE $name"
done
echo REST-DONE
