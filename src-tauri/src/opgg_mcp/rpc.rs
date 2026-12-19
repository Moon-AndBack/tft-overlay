use std::sync::LazyLock;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, CONTENT_TYPE};
use serde_json::{json, Value};

use super::normalize::normalize_champions;
use super::{
    CONNECT_TIMEOUT_SECS, MCP_ENDPOINT, MCP_PROTOCOL_VERSION, MCP_TOOL_NAME, REQUEST_TIMEOUT_SECS,
    RETRY_DELAY_MILLIS, SESSION_HEADER,
};
// ---------------------------------------------------------------------------
// HTTP 客户端与 MCP JSON-RPC 传输
// ---------------------------------------------------------------------------

pub(crate) static HTTP_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(CONNECT_TIMEOUT_SECS))
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .expect("构建 op.gg MCP HTTP 客户端失败")
});

pub(crate) fn describe_reqwest_error(err: &reqwest::Error) -> String {
    if err.is_timeout() {
        "请求超时".to_string()
    } else if err.is_connect() {
        format!("连接失败 ({err})")
    } else if err.is_body() || err.is_decode() {
        format!("读取响应失败 ({err})")
    } else {
        err.to_string()
    }
}

/// MCP 必需请求头；`session_id` 有值时附带 `mcp-session-id`。
pub(crate) fn mcp_headers(session_id: Option<&str>) -> Result<HeaderMap, String> {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    headers.insert(
        ACCEPT,
        HeaderValue::from_static("application/json, text/event-stream"),
    );
    headers.insert(
        "MCP-Protocol-Version",
        HeaderValue::from_static(MCP_PROTOCOL_VERSION),
    );
    if let Some(session_id) = session_id {
        let value = HeaderValue::from_str(session_id)
            .map_err(|err| format!("无效的 MCP 会话 ID: {err}"))?;
        headers.insert(SESSION_HEADER, value);
    }
    Ok(headers)
}

/// 从 JSON-RPC `error` 对象提取可读消息（含错误码）。
pub(crate) fn rpc_error_message(value: &Value) -> Option<String> {
    let error = value.get("error")?;
    let message = error
        .get("message")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("");
    let code = error.get("code").and_then(Value::as_i64);
    Some(match (code, message.is_empty()) {
        (Some(code), false) => format!("{message} (code={code})"),
        (Some(code), true) => format!("code={code}"),
        (None, false) => message.to_string(),
        (None, true) => {
            let raw = error.to_string();
            raw.chars().take(160).collect()
        }
    })
}

/// 非 2xx 响应体的简短错误说明：优先 JSON-RPC error.message，其次截取前 160 字符；HTML 页不返回。
pub(crate) fn extract_rpc_error_message_from_text(text: &str) -> Option<String> {
    let trimmed = text.trim();
    if trimmed.is_empty() || trimmed.starts_with('<') {
        return None;
    }
    if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
        if let Some(message) = rpc_error_message(&value) {
            return Some(message);
        }
    }
    Some(trimmed.chars().take(160).collect())
}

/// 解析 MCP HTTP 响应体：
/// - `application/json`：直接按 JSON 解析；
/// - `text/event-stream`（SSE 兼容）：取 `data:` 行里的 JSON，优先返回带 `result` / `error` 的消息。
pub(crate) fn parse_rpc_body(content_type: &str, body: &str) -> Result<Value, String> {
    let trimmed = body.trim();
    if trimmed.is_empty() {
        return Err("MCP 返回空响应".to_string());
    }
    if content_type
        .to_ascii_lowercase()
        .contains("text/event-stream")
    {
        let mut first: Option<Value> = None;
        for line in trimmed.lines() {
            let Some(data) = line.trim().strip_prefix("data:") else {
                continue;
            };
            let data = data.trim();
            if data.is_empty() || data == "[DONE]" {
                continue;
            }
            let Ok(value) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            if value.get("result").is_some() || value.get("error").is_some() {
                return Ok(value);
            }
            first.get_or_insert(value);
        }
        return first.ok_or_else(|| "MCP 事件流响应中没有可解析的 JSON 数据".to_string());
    }
    serde_json::from_str::<Value>(trimmed).map_err(|err| format!("MCP 响应不是合法 JSON: {err}"))
}

pub(crate) struct RpcReply {
    value: Value,
    session_id: Option<String>,
}

/// 发送一条 JSON-RPC 请求（期望 2xx + JSON/SSE 响应体），返回解析后的消息与响应头里的会话 ID。
pub(crate) async fn post_rpc(body: &Value, session_id: Option<&str>) -> Result<RpcReply, String> {
    let headers = mcp_headers(session_id)?;
    let response = HTTP_CLIENT
        .post(MCP_ENDPOINT)
        .headers(headers)
        .json(body)
        .send()
        .await
        .map_err(|err| describe_reqwest_error(&err))?;

    let status = response.status();
    let header_session = response
        .headers()
        .get(SESSION_HEADER)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string();
    let text = response
        .text()
        .await
        .map_err(|err| describe_reqwest_error(&err))?;

    if !status.is_success() {
        let detail = extract_rpc_error_message_from_text(&text);
        return Err(match detail {
            Some(message) => format!("MCP 返回 HTTP {}: {message}", status.as_u16()),
            None => format!("MCP 返回 HTTP {}", status.as_u16()),
        });
    }

    let value = parse_rpc_body(&content_type, &text)?;
    Ok(RpcReply {
        value,
        session_id: header_session,
    })
}

/// 发送 JSON-RPC 通知（无 id、无响应体，`notifications/initialized` 正常返回 202 空 body）。
pub(crate) async fn post_notification(
    body: &Value,
    session_id: Option<&str>,
) -> Result<(), String> {
    let headers = mcp_headers(session_id)?;
    let response = HTTP_CLIENT
        .post(MCP_ENDPOINT)
        .headers(headers)
        .json(body)
        .send()
        .await
        .map_err(|err| describe_reqwest_error(&err))?;

    let status = response.status();
    let text = response.text().await.unwrap_or_default();
    if !status.is_success() {
        let detail = extract_rpc_error_message_from_text(&text);
        return Err(match detail {
            Some(message) => format!("MCP 通知返回 HTTP {}: {message}", status.as_u16()),
            None => format!("MCP 通知返回 HTTP {}", status.as_u16()),
        });
    }
    Ok(())
}

/// 从 `tools/call` 的 JSON-RPC 响应中取出 MCP 工具返回的文本（`result.content[0].text`）。
pub(crate) fn extract_tool_result_text(rpc: &Value) -> Result<&str, String> {
    if let Some(message) = rpc_error_message(rpc) {
        return Err(format!("MCP 工具调用返回 JSON-RPC 错误: {message}"));
    }
    let result = rpc
        .get("result")
        .filter(|v| v.is_object())
        .ok_or_else(|| "MCP 工具调用响应缺少 result".to_string())?;
    if result.get("isError").and_then(Value::as_bool) == Some(true) {
        let message = result
            .get("content")
            .and_then(Value::as_array)
            .and_then(|items| {
                items
                    .iter()
                    .find_map(|item| item.get("text").and_then(Value::as_str))
            })
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("工具返回错误");
        return Err(format!("MCP 工具返回错误: {message}"));
    }
    result
        .get("content")
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .filter(|item| {
            item.get("type")
                .and_then(Value::as_str)
                .map(|kind| kind == "text")
                .unwrap_or(true)
        })
        .and_then(|item| item.get("text"))
        .and_then(Value::as_str)
        .ok_or_else(|| "MCP 工具响应缺少 result.content[0].text".to_string())
}

/// 单轮完整调用流程：initialize → notifications/initialized → tools/call。
pub(crate) async fn fetch_item_champions_once(item_key: &str) -> Result<Vec<Value>, String> {
    // 1) initialize：若响应头下发 mcp-session-id，则后续请求带上
    let init_body = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": MCP_PROTOCOL_VERSION,
            "capabilities": {},
            "clientInfo": { "name": "tft-overlay", "version": "0.1" }
        }
    });
    let init = post_rpc(&init_body, None).await?;
    if let Some(message) = rpc_error_message(&init.value) {
        return Err(format!("MCP initialize 返回 JSON-RPC 错误: {message}"));
    }
    if init.value.get("result").filter(|v| v.is_object()).is_none() {
        return Err("MCP initialize 响应缺少 result".to_string());
    }
    let session_id = init.session_id;

    // 2) notifications/initialized（202 空响应体）
    let note_body = json!({ "jsonrpc": "2.0", "method": "notifications/initialized" });
    post_notification(&note_body, session_id.as_deref()).await?;

    // 3) tools/call：调用 tft_list_champions_for_item
    let call_body = json!({
        "jsonrpc": "2.0",
        "id": 2,
        "method": "tools/call",
        "params": {
            "name": MCP_TOOL_NAME,
            "arguments": { "item_id": item_key }
        }
    });
    let call = post_rpc(&call_body, session_id.as_deref()).await?;
    let text = extract_tool_result_text(&call.value)?;
    let raw: Value = serde_json::from_str(text.trim())
        .map_err(|err| format!("MCP 工具返回内容不是合法 JSON: {err}"))?;
    normalize_champions(&raw)
}

/// 抓取适配指定装备的英雄统计；失败等待 600ms 重试 1 次。
pub(crate) async fn fetch_item_champions(item_key: &str) -> Result<Vec<Value>, String> {
    let mut last_error = String::new();
    for attempt in 0..2 {
        match fetch_item_champions_once(item_key).await {
            Ok(champions) => return Ok(champions),
            Err(err) => {
                last_error = err;
                if attempt == 1 {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(RETRY_DELAY_MILLIS)).await;
            }
        }
    }
    Err(last_error)
}
