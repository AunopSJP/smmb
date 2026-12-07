#!/bin/sh
# baseline 2 รอบ (พิสูจน์ว่านิ่ง) แล้วตามด้วย build ที่ต้องการทดสอบ — รันทีละชุดเท่านั้น (ห้ามขนานกับ chain อื่น)
NAME="${1:-new}"; WEB="${2:-http://localhost:4213}"
[ -d .visual/A-base ] || sh visual/run-tier-a.sh .visual/A-base
[ -d .visual/A-base2 ] || sh visual/run-tier-a.sh .visual/A-base2
sh visual/run-tier-a.sh ".visual/A-$NAME" "$WEB"
echo CHAIN-DONE
