//! op.gg 官方 MCP 补充模块：装备 → 适配英雄统计排行（`tft_list_champions_for_item`）。
//!
//! 与 `opgg.rs`（中文站 RSC 抓取）互补，本模块走 op.gg 官方 MCP（Streamable HTTP，匿名免费）：
//! - 端点：`POST https://mcp-api.op.gg/mcp`，JSON-RPC 2.0；
//! - 流程：`initialize` → `notifications/initialized`（202 空响应）→ `tools/call`，
//!   若 `initialize` 响应带 `mcp-session-id` 则后续请求带上该头；
//! - 响应：`result.content[0].text` 为字符串化 JSON（需二次解析），顶层为数组，每项
//!   `{ characterId, totalCount, winCount, top4Count, winRate, top4Rate, avgPlacement }`；
//! - 非法枚举（不存在的 item_id）返回 HTTP 200 + 空数组，视为成功响应并正常缓存；
//! - 失败（网络 / 超时 / 解析 / JSON-RPC error）时回退同 itemKey 最近一次成功缓存，
//!   无缓存则返回中文 `Err`。
//!
//! 缓存：SQLite（`%LOCALAPPDATA%\tft-overlay\tft.db` 的 `opgg_cache` 表，
//! module = `item-champions`、cache_key = itemKey）；失败时回退同 itemKey 最近一次成功缓存。

mod cache;
mod commands;
mod normalize;
mod rpc;

pub use commands::*;

const MCP_ENDPOINT: &str = "https://mcp-api.op.gg/mcp";
const MCP_PROTOCOL_VERSION: &str = "2025-06-18";
const MCP_TOOL_NAME: &str = "tft_list_champions_for_item";
const MCP_SOURCE: &str = "opgg-mcp";
const SESSION_HEADER: &str = "mcp-session-id";

const CONNECT_TIMEOUT_SECS: u64 = 10;
const REQUEST_TIMEOUT_SECS: u64 = 20;
const RETRY_DELAY_MILLIS: u64 = 600;

const MODULE_ITEM_CHAMPIONS: &str = "item-champions";

#[cfg(test)]
mod tests_cache;
#[cfg(test)]
mod tests_live;
#[cfg(test)]
mod tests_rpc;
