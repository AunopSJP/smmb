//! ตู้จำลองภาษา Rust
//! บทที่ 1: ส่ง boot หนึ่งครั้ง
//! บทที่ 2: boot แล้ววนถือ long-poll รอรับงาน (โปรโตคอล §2.3)

mod client; // client.rs = ตัวส่งคำขอที่เซ็นลายเซ็นให้เอง
mod sign; // sign.rs = สูตรลายเซ็น

use std::error::Error;
use std::time::Duration;

use client::BoxClient;

/// อ่านตัวแปรแวดล้อม · `Result` = ได้ค่า (Ok) หรือได้ error (Err) อย่างใดอย่างหนึ่ง
fn env(name: &str) -> Result<String, String> {
    std::env::var(name).map_err(|_| format!("ยังไม่ได้ตั้งตัวแปร {name}"))
}

/// server ยอมให้รอได้ไม่เกิน 50 วิ
const WAIT_S: u64 = 50;

// async = ฟังก์ชันที่ "รอ" งานเครือข่ายได้โดยไม่บล็อกเธรด · tokio คือตัวที่คอยขับให้มันทำงาน
#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    // เครื่องหมาย ? = ถ้าเป็น error ให้ออกจากฟังก์ชันพร้อม error นั้นเลย
    let url = std::env::var("SMMB_URL").unwrap_or_else(|_| "http://localhost:3000".to_string());
    // mut = ตัวแปรนี้แก้ค่าได้ (ตู้ต้องจำเวลาของ server ที่ได้กลับมา)
    let mut cabinet = BoxClient::new(&url, env("SMMB_BOX")?, env("SMMB_SECRET")?);

    let body = serde_json::json!({ "fw": "rust-0.2", "config_ver": 0, "battery_pct": 87 }).to_string();
    let boot = cabinet.call("POST", "/v1/box/boot", body).await?;
    if boot.status != 200 {
        return Err("boot ไม่ผ่าน — ตรวจ SMMB_URL / SMMB_BOX / SMMB_SECRET".into());
    }

    // Value["ชื่อ"] อ่านฟิลด์ใน JSON · ไม่มีฟิลด์ก็ได้ null ไม่พัง
    // as_u64() คืน Option: Some(เลข) หรือ None · unwrap_or(0) = ถ้า None ใช้ 0
    let mut config_ver = boot.json["config_ver"].as_u64().unwrap_or(0);
    println!("ออนไลน์แล้ว · รอรับงาน (Ctrl+C หยุด)");

    // loop = วนไม่รู้จบ
    loop {
        let path = format!("/v1/box/jobs?wait={WAIT_S}&config_ver={config_ver}");

        // match = แยกทางตามผลลัพธ์ · compiler บังคับให้จัดการครบทุกทาง ลืม Err ไม่ได้
        // ตรงนี้ไม่ใช้ ? เพราะเน็ตหลุดแล้วตู้ต้องลองใหม่ ไม่ใช่ปิดโปรแกรม
        let reply = match cabinet.call("GET", &path, String::new()).await {
            Ok(reply) => reply,
            Err(err) => {
                println!("เน็ตมีปัญหา: {err} — ลองใหม่ใน 10 วิ");
                tokio::time::sleep(Duration::from_secs(10)).await;
                continue; // กลับไปต้นรอบ
            }
        };

        match reply.status {
            204 => continue, // ครบเวลา ไม่มีงาน → ถือรอบใหม่ทันที
            200 => {}
            _ => {
                // เช่น 401 ลายเซ็นผิด — หน่วงไว้ ไม่ยิงรัวใส่ server
                tokio::time::sleep(Duration::from_secs(10)).await;
                continue;
            }
        }

        if let Some(ver) = reply.json["config_ver"].as_u64() {
            config_ver = ver;
        }
        // if let = ทำเฉพาะตอนที่มีค่าตรงรูปแบบ (มี job จริง ๆ)
        if let Some(job_id) = reply.json["job"]["job_id"].as_str() {
            println!("ได้งาน {job_id} — บทที่ 3 จะตอบ ready + ส่งผลอ่าน QR");
        }
        if let Some(kind) = reply.json["command"]["type"].as_str() {
            println!("ได้คำสั่ง {kind} — ยังไม่ทำอะไร");
            // เรายังไม่ตอบรับคำสั่ง server จึงส่งมาซ้ำทันที → พักก่อน
            tokio::time::sleep(Duration::from_secs(10)).await;
        }
    }
}
