//! op.gg 数据抓取 / 解析 / 缓存模块。
//!
//! 数据来源：op.gg 中文站（Next.js App Router）的 RSC flight 响应（请求头 `RSC: 1`）。
//! 每个 `opgg_*` 命令的处理流程：
//! 1. 归一化参数（region=global、tier=PLATINUM+、window=72；空串/空白按未传处理）；
//! 2. 直连抓取 RSC flight 文本 → 解析 flight 行并还原 `$<row>:<path>` 引用 → 归一化为
//!    `docs/api-contract.md` 定义的结构；
//! 3. 成功：写入 SQLite 缓存（`%LOCALAPPDATA%\tft-overlay\tft.db` 的 `opgg_cache` 表），
//!    返回 `cache: { fromCache: false, cachedAt }`；
//! 4. 失败：回退到同模块 + 同查询参数（+ 实体 id）的最近一次成功缓存，返回
//!    `cache: { fromCache: true, cachedAt: 原写入时间 }`；无缓存则返回中文 `Err`。
//!
//! 归一化结构与字段约定见 `docs/api-contract.md`；解析要点见 `docs/opgg-notes.md`。

mod augments;
mod cache;
mod champions;
mod commands;
mod comp_detail;
mod comp_detail_extra;
mod comps;
mod extract;
mod fetch;
mod flight;
mod helpers;
mod items;
mod loaders;
mod patches;

pub use commands::*;

const BASE_URL: &str = "https://op.gg/zh-cn/tft/meta-trends";
const ITEMS_GUIDE_URL: &str = "https://op.gg/zh-cn/tft/game-guide/items";
const CHAMPION_DETAIL_BASE: &str = "https://op.gg/zh-cn/tft/meta-trends/champion/";
const ITEM_DETAIL_BASE: &str = "https://op.gg/zh-cn/tft/meta-trends/item/";
const USER_AGENT_VALUE: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DEFAULT_REGION: &str = "global";
const DEFAULT_TIER: &str = "PLATINUM+";
const DEFAULT_WINDOW: &str = "72";

const CONNECT_TIMEOUT_SECS: u64 = 15;
const REQUEST_TIMEOUT_SECS: u64 = 90;
const MAX_FLIGHT_REF_DEPTH: usize = 32;

const MODULE_COMPS: &str = "comps";
const MODULE_COMP_DETAIL: &str = "comp-detail";
const MODULE_CHAMPIONS: &str = "champions";
const MODULE_CHAMPION_DETAIL: &str = "champion-detail";
const MODULE_AUGMENTS: &str = "augments";
const MODULE_ITEMS_GUIDE: &str = "items-guide";
const MODULE_ITEM_STATS: &str = "item-stats";
const MODULE_ITEM_DETAIL: &str = "item-detail";

#[cfg(test)]
mod tests_augments_items;
#[cfg(test)]
mod tests_cache;
#[cfg(test)]
mod tests_champions;
#[cfg(test)]
mod tests_common;
#[cfg(test)]
mod tests_comp_detail;
#[cfg(test)]
mod tests_comp_detail_extra;
#[cfg(test)]
mod tests_comps;
#[cfg(test)]
mod tests_comps_fixture;
#[cfg(test)]
mod tests_flight;
#[cfg(test)]
mod tests_item_detail;
#[cfg(test)]
mod tests_item_stats;
#[cfg(test)]
mod tests_live;
#[cfg(test)]
mod tests_patches;
#[cfg(test)]
mod tests_read_cache;
