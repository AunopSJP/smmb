//! ตัวส่งคำขอของตู้ — ใส่ header + ลายเซ็นให้ทุกครั้ง

use std::error::Error;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::Value;

use crate::sign;

/// struct = กล่องรวมข้อมูลที่ต้องใช้ด้วยกันตลอด
pub struct BoxClient {
    http: reqwest::Client, // ใช้ตัวเดิมซ้ำ จะได้ไม่ต้องต่อใหม่ทุกคำขอ
    base_url: String,
    box_id: String,
    secret: String,
    clock_offset: i64, // เวลา server ลบเวลาเครื่องเรา (วินาที)
}

/// สิ่งที่ server ตอบกลับมา
pub struct Reply {
    pub status: u16,
    pub json: Value, // ไม่มี body (204) = Value::Null
}

fn local_time() -> i64 {
    // unwrap_or_default = ถ้านาฬิกาเครื่องย้อนก่อนปี 1970 ให้ถือเป็น 0
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() as i64
}

// impl = ฟังก์ชันที่เป็นของ struct นี้
impl BoxClient {
    pub fn new(base_url: &str, box_id: String, secret: String) -> Self {
        BoxClient {
            http: reqwest::Client::new(),
            base_url: base_url.trim_end_matches('/').to_string(),
            box_id,
            secret,
            clock_offset: 0,
        }
    }

    /// `&mut self` = ฟังก์ชันนี้ยืมตัวเองมา "แก้" ได้ (อัปเดต clock_offset)
    /// path ต้องรวม query ด้วย เพราะเซ็นจากข้อความเดียวกับที่ส่ง
    pub async fn call(&mut self, method: &str, path: &str, body: String) -> Result<Reply, Box<dyn Error>> {
        let ts = (local_time() + self.clock_offset) as u64;
        // nonce = เลขสุ่ม 6 ไบต์ ใช้ครั้งเดียว กันคนดักคำขอไปส่งซ้ำ
        let nonce = hex::encode(rand::random::<[u8; 6]>());
        let signature = sign::sign_request(&self.secret, method, path, ts, &nonce, body.as_bytes());

        let mut request = self
            .http
            .request(method.parse()?, format!("{}{path}", self.base_url))
            // long-poll รอได้ 50 วิ จึงต้องเผื่อมากกว่านั้น
            .timeout(Duration::from_secs(65))
            .header("X-Box-Id", &self.box_id)
            .header("X-Timestamp", ts.to_string())
            .header("X-Nonce", &nonce)
            .header("X-Signature", signature);
        if !body.is_empty() {
            request = request.header("Content-Type", "application/json").body(body);
        }
        let response = request.send().await?;

        let status = response.status().as_u16();
        // ตั้งนาฬิกาตาม server เหมือนตู้จริง (ต่างเกิน 60 วิ server ไม่รับ)
        // and_then = ทำขั้นต่อไปเฉพาะเมื่อขั้นก่อนได้ค่า
        let server_time = response
            .headers()
            .get("x-server-time")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<i64>().ok());
        if let Some(server_time) = server_time {
            self.clock_offset = server_time - local_time();
        }

        let text = response.text().await?;
        println!("{} {method} {path} → {status} {text}", self.box_id);
        let json = serde_json::from_str(&text).unwrap_or(Value::Null);
        Ok(Reply { status, json })
    }
}
