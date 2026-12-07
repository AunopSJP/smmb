#!/bin/sh
# ถ่าย baseline สด + build ใหม่ ต่อกันในสถานะเดียวกัน (เคลียร์ session ค้างของ owner ก่อน) — รันทีละชุด 2 โปรเซส
#   sh visual/run-pair.sh <ชื่อชุดใหม่> [url-ใหม่]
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
sh visual/run-tier-a.sh .visual/A-base3 $BASE
sh visual/run-tier-a.sh ".visual/A-$NEW" "$WEB"
echo PAIR-DONE
