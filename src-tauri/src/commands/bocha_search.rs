#![allow(non_snake_case)]

//! Bocha 搜索设置的 tauri command。
//! 让前端能读写 Bocha 配置、测试连通性、查询用量。

use crate::error::AppError;
use crate::settings::{self, BochaSearchSettings};

/// 读取 Bocha 搜索设置。
#[tauri::command]
pub fn get_bocha_search_settings() -> Option<BochaSearchSettings> {
    settings::get_bocha_search_settings()
}

/// 保存 Bocha 搜索设置（传 None 清除）。
#[tauri::command]
pub fn save_bocha_search_settings(
    settings: Option<BochaSearchSettings>,
) -> Result<(), AppError> {
    settings::set_bocha_search_settings(settings)
}

/// 测试 Bocha API key 是否有效（发一个最小搜索请求）。
/// 返回 { ok, status, message, result_count? }
#[tauri::command]
pub async fn test_bocha_search() -> Result<serde_json::Value, AppError> {
    let cfg = settings::get_bocha_search_settings().ok_or_else(|| {
        AppError::localized(
            "bocha.not_configured",
            "未配置 Bocha 搜索",
            "Bocha search is not configured.",
        )
    })?;
    if cfg.api_key.trim().is_empty() {
        return Err(AppError::localized(
            "bocha.api_key.empty",
            "Bocha API key 为空",
            "Bocha API key is empty.",
        ));
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| AppError::Message(format!("构建 HTTP 客户端失败: {e}")))?;

    let body = serde_json::json!({ "query": "test", "count": 1, "summary": true });
    let resp = client
        .post(&cfg.search_url)
        .header("Authorization", format!("Bearer {}", cfg.api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| AppError::Message(format!("Bocha 请求失败: {e}")))?;

    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| AppError::Message(format!("读取 Bocha 响应失败: {e}")))?;

    if status.is_success() {
        let v: serde_json::Value = serde_json::from_str(&text).unwrap_or(serde_json::json!({}));
        let count = v
            .get("data")
            .and_then(|d| d.get("webPages"))
            .and_then(|w| w.get("value"))
            .and_then(|a| a.as_array())
            .map(|a| a.len())
            .unwrap_or(0);
        Ok(serde_json::json!({
            "ok": true,
            "status": status.as_u16(),
            "message": format!("连接成功，返回 {} 条结果", count),
            "result_count": count,
        }))
    } else {
        Ok(serde_json::json!({
            "ok": false,
            "status": status.as_u16(),
            "message": format!("Bocha 返回 {}: {}", status.as_u16(), &text[..text.len().min(200)]),
        }))
    }
}
