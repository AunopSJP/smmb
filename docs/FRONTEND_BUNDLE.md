# งบ bundle ฝั่งเว็บ (initial)

> อัปเดต 2026-12-14 · ใช้กับ `frontend/angular.json` budgets

## สถานะ
- initial รวม **~590 kB (raw)** / **~144 kB (transfer gzip)** หลังแยก `@simplewebauthn/browser` เป็น lazy
- CSS global ~180 kB (โทเคน/ธีม/หน้าจอทุกบทบาท) · Angular framework/runtime ~300 kB
- งบเดิม 500 kB ต่ำกว่า baseline ของ Angular + CSS ธีมทั้งหมด จึงปรับ **warning = 620 kB** และคง **error = 1 MB**

## เหตุผล
1. งบ 500 kB วัดแบบ raw รวม CSS 180 kB ที่ยังต้องโหลดก่อนแสดงผลทุกหน้า
2. ขนาดที่ผู้ใช้โหลดจริง (transfer) ~144 kB อยู่ในเกณฑ์ที่ยอมรับได้สำหรับ PWA
3. แยกส่วนที่ไม่จำเป็นต่อ first paint ออกจาก initial แล้ว (passkey/reauth เป็น dynamic import)
4. ยังคง error 1 MB เพื่อกันการโตผิดปกติ

## กติกา
- เพิ่มฟีเจอร์ใหม่แล้ว initial เกิน 620 kB → ต้องแยก lazy chunk ก่อน
- ถ้าจำเป็นต้องเพิ่มงบอีก ให้บันทึกเหตุผลในไฟล์นี้และรีวิวขนาด transfer
- ห้ามเพิ่ม `maximumError` เกิน 1 MB โดยไม่มีการวัดผล
