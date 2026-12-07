#!/bin/sh
# ตรวจซ้ำหน้าที่ไม่นิ่ง: เคลียร์ session ค้างของ owner แล้วถ่าย S-mydata ทั้ง baseline/ใหม่ + ถ่าย D10,D09 ซ้ำหลายรอบ
#   sh visual/recheck.sh <ชื่อรอบใหม่ เช่น m1> [url-ใหม่]
NEW="${1:-m1}"; WEB="${2:-http://localhost:4213}"; BASE=http://localhost:4212
node -e "
const b='$BASE';
(async()=>{
  const r=await fetch(b+'/api/v1/auth/signin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone:'0812345678',password:'demo1234'})});
  const c=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
  const o=await fetch(b+'/api/v1/me/sessions/revoke-others',{method:'POST',headers:{'content-type':'application/json',cookie:c},body:'{}'});
  console.log('revoke-others',o.status,await o.text());
  await fetch(b+'/api/v1/auth/signout',{method:'POST',headers:{cookie:c}});
})()"
W=390,599,600,700,701,768,1023,1024,1279,1280,1440
node visual/capture.mjs --out .visual/R-mydata-base1 --web $BASE --widths $W --roles owner --only S-mydata | tail -1
node visual/capture.mjs --out .visual/R-mydata-base2 --web $BASE --widths $W --roles owner --only S-mydata | tail -1
node visual/capture.mjs --out .visual/R-mydata-$NEW --web $WEB --widths $W --roles owner --only S-mydata | tail -1
for k in 1 2 3 4 5 6; do
  node visual/capture.mjs --out .visual/R-d-base$k --web $BASE --widths 390,600,700,1440 --roles admin --only D10,D09 | tail -1
  node visual/capture.mjs --out .visual/R-d-$NEW-$k --web $WEB --widths 390,600,700,1440 --roles admin --only D10,D09 | tail -1
done
echo RECHECK-DONE
