//! ลายเซ็นของตู้ — สูตรเดียวกับ backend/src/box/box-crypto.ts (โปรโตคอล §1)
//! แก้สูตรที่ server → ต้องแก้ที่นี่ด้วย (เทสต์ด้านล่างใช้ค่าตัวอย่างชุดเดียวกัน)

use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256};

/// SHA-256 ของข้อมูล แล้วแปลงเป็นตัวอักษร hex
///
/// `&[u8]` = "ยืม" ก้อนไบต์มาอ่านเฉย ๆ ไม่ได้เป็นเจ้าของ คนเรียกยังใช้ต่อได้
/// `String` = ข้อความก้อนใหม่ที่ฟังก์ชันนี้สร้าง แล้วยกให้คนเรียกเป็นเจ้าของ
pub fn sha256_hex(data: &[u8]) -> String {
    hex::encode(Sha256::digest(data))
}

/// X-Signature = hex(HMAC-SHA256(รหัสลับตู้, "METHOD|PATH|TIMESTAMP|NONCE|sha256hex(body)"))
pub fn sign_request(secret: &str, method: &str, path: &str, ts: u64, nonce: &str, body: &[u8]) -> String {
    let message = format!("{method}|{path}|{ts}|{nonce}|{}", sha256_hex(body));

    // คีย์คือตัวอักษร 64 ตัวของรหัสลับตรง ๆ (ไม่ต้องแปลง hex กลับเป็นไบต์)
    // expect = ถ้าพังให้หยุดโปรแกรมพร้อมข้อความนี้ · HMAC รับคีย์ยาวเท่าไรก็ได้ จึงไม่มีทางพัง
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("HMAC รับคีย์ได้ทุกขนาด");
    mac.update(message.as_bytes());

    // บรรทัดสุดท้ายที่ไม่มี ; คือค่าที่ฟังก์ชันคืนออกไป
    hex::encode(mac.finalize().into_bytes())
}

// โค้ดในบล็อกนี้ถูกคอมไพล์เฉพาะตอน `cargo test`
#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "65dafb799784ed3b28d608b1f06bc7201ab8097735360ae35682f339428ea35f";

    #[test]
    fn post_matches_server() {
        let body = br#"{"fw":"1.0.3","config_ver":0,"battery_pct":87}"#;
        assert_eq!(
            sign_request(SECRET, "POST", "/v1/box/boot", 1761123456, "9f2c41ab77e0", body),
            "ba685f7b6f384ac1b514ef80e43e8bbe70f4c9bda93ded8205f1889f9b0f7ff8"
        );
    }

    #[test]
    fn get_with_empty_body_matches_server() {
        assert_eq!(
            sign_request(SECRET, "GET", "/v1/box/jobs?wait=50", 1761123500, "a1b2c3d4e5f6", b""),
            "86c6520798d17a12cf2af3d156f02f1a361cb5ac3138245135d6176bd901de6c"
        );
    }
}
