use std::sync::LazyLock;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, ACCEPT_LANGUAGE, USER_AGENT};

use super::{
    CHAMPION_DETAIL_BASE, CONNECT_TIMEOUT_SECS, ITEM_DETAIL_BASE, REQUEST_TIMEOUT_SECS,
    USER_AGENT_VALUE,
};
// ---------------------------------------------------------------------------
// HTTP 客户端与抓取
// ---------------------------------------------------------------------------

/// 源站必需的请求头：`User-Agent`、`Accept-Language`、`RSC: 1`（缺 UA 会超时，缺 RSC 会拿到 HTML）。
pub(crate) fn default_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static(USER_AGENT_VALUE));
    headers.insert(ACCEPT_LANGUAGE, HeaderValue::from_static("zh-CN,zh;q=0.9"));
    headers.insert("RSC", HeaderValue::from_static("1"));
    headers
}

pub(crate) static HTTP_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .default_headers(default_headers())
        // 源站经 CloudFront 提供 HTTP/1.1 流式 RSC；固定 HTTP/1.1 避免 HTTP/2 流控下偶发的大响应卡住。
        .http1_only()
        .connect_timeout(Duration::from_secs(CONNECT_TIMEOUT_SECS))
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .expect("构建 op.gg HTTP 客户端失败")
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

/// 单次请求：`Err((可读原因, 是否值得重试))`。
pub(crate) async fn request_once(
    url: &str,
    query: &[(&str, &str)],
) -> Result<String, (String, bool)> {
    let response = HTTP_CLIENT
        .get(url)
        .query(query)
        .send()
        .await
        .map_err(|err| (describe_reqwest_error(&err), true))?;

    let status = response.status();
    if !status.is_success() {
        let retryable = status.is_server_error() || status.as_u16() == 429;
        return Err((format!("源站返回 HTTP {}", status.as_u16()), retryable));
    }

    let body = response
        .text()
        .await
        .map_err(|err| (describe_reqwest_error(&err), true))?;
    if body.trim().is_empty() {
        return Err(("源站返回空响应".to_string(), true));
    }
    let head = body.trim_start();
    if head.starts_with("<!DOCTYPE") || head.starts_with("<html") {
        return Err(("源站返回 HTML 页面而非 RSC 数据".to_string(), true));
    }
    Ok(body)
}

/// 请求 RSC flight 文本；超时 / 网络错误 / 5xx / 空响应时重试 1 次。
pub(crate) async fn fetch_rsc(url: &str, query: &[(&str, &str)]) -> Result<String, String> {
    let mut last_error = String::new();
    for attempt in 0..2 {
        match request_once(url, query).await {
            Ok(body) => return Ok(body),
            Err((message, retryable)) => {
                last_error = message;
                if !retryable || attempt == 1 {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(600)).await;
            }
        }
    }
    Err(last_error)
}

/// 把英雄 key 作为单个路径段追加到详情地址（自动做路径编码）。
pub(crate) fn champion_detail_url(champion_key: &str) -> Result<String, String> {
    let mut url = reqwest::Url::parse(CHAMPION_DETAIL_BASE)
        .map_err(|err| format!("构造英雄详情地址失败: {err}"))?;
    url.path_segments_mut()
        .map_err(|_| "构造英雄详情地址失败: 无法追加路径".to_string())?
        .pop_if_empty()
        .push(champion_key);
    Ok(url.to_string())
}

/// 把装备 key 作为单个路径段追加到详情地址（自动做路径编码）。
pub(crate) fn item_detail_url(item_key: &str) -> Result<String, String> {
    let mut url = reqwest::Url::parse(ITEM_DETAIL_BASE)
        .map_err(|err| format!("构造装备详情地址失败: {err}"))?;
    url.path_segments_mut()
        .map_err(|_| "构造装备详情地址失败: 无法追加路径".to_string())?
        .pop_if_empty()
        .push(item_key);
    Ok(url.to_string())
}

pub(crate) fn is_flight_not_found(text: &str) -> bool {
    text.contains("NEXT_HTTP_ERROR_FALLBACK;404") || text.contains("NEXT_NOT_FOUND")
}
