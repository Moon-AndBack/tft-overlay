use std::future::Future;
use std::path::Path;

use serde_json::Value;

use super::augments::normalize_augments_data;
use super::cache::{attach_cache, fetch_with_cache, read_cache};
use super::champions::{normalize_champion_detail, normalize_champions_data};
use super::comp_detail::normalize_comp_detail;
use super::comps::normalize_comps_payload;
use super::extract::{
    extract_champion_detail, extract_comp_detail, extract_comps_payload, extract_item_detail,
    extract_tab_data, is_augments_tab_data, is_champions_tab_data, is_item_stats_data,
    is_items_guide_data,
};
use super::fetch::{champion_detail_url, fetch_rsc, is_flight_not_found, item_detail_url};
use super::flight::FlightDoc;
use super::helpers::normalize_param;
use super::items::{normalize_item_detail, normalize_item_stats_data, normalize_items_guide_data};
use super::{
    BASE_URL, DEFAULT_REGION, DEFAULT_TIER, DEFAULT_WINDOW, ITEMS_GUIDE_URL, MODULE_AUGMENTS,
    MODULE_CHAMPIONS, MODULE_CHAMPION_DETAIL, MODULE_COMPS, MODULE_COMP_DETAIL, MODULE_ITEMS_GUIDE,
    MODULE_ITEM_DETAIL, MODULE_ITEM_STATS,
};
// ---------------------------------------------------------------------------
// 缓存键与只读缓存（`opgg_read_cache`）
// ---------------------------------------------------------------------------

// 缓存键格式只在下面的函数中定义一次：抓取命令（load_*）与只读缓存命令共用，
// 避免两侧键格式漂移导致读不到刚写入的缓存。

pub(crate) fn comps_cache_key(region: &str, tier: &str, window: &str) -> String {
    format!("{MODULE_COMPS}:{region}:{tier}:{window}")
}

pub(crate) fn comp_detail_cache_key(
    deck_id: &str,
    region: &str,
    tier: &str,
    window: &str,
) -> String {
    format!("{MODULE_COMP_DETAIL}:{region}:{tier}:{window}:{deck_id}")
}

pub(crate) fn champions_cache_key(region: &str) -> String {
    format!("{MODULE_CHAMPIONS}:{region}")
}

pub(crate) fn champion_detail_cache_key(champion_key: &str, region: &str, tier: &str) -> String {
    format!("{MODULE_CHAMPION_DETAIL}:{champion_key}:{region}:{tier}")
}

pub(crate) fn augments_cache_key() -> String {
    MODULE_AUGMENTS.to_string()
}

pub(crate) fn items_guide_cache_key() -> String {
    MODULE_ITEMS_GUIDE.to_string()
}

pub(crate) fn item_stats_cache_key(region: &str, tier: &str) -> String {
    format!("{MODULE_ITEM_STATS}:{region}:{tier}")
}

pub(crate) fn item_detail_cache_key(item_key: &str, region: &str, tier: &str) -> String {
    format!("{MODULE_ITEM_DETAIL}:{item_key}:{region}:{tier}")
}

/// `opgg_read_cache` 的 kind：与 8 个数据命令一一对应。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CacheKind {
    Comps,
    CompDetail,
    Champions,
    ChampionDetail,
    Augments,
    ItemsGuide,
    ItemStats,
    ItemDetail,
}

impl CacheKind {
    /// 解析前端传入的 kind：忽略大小写、首尾空白与 `-`/`_` 分隔
    /// （`compDetail` / `comp_detail` / `comp-detail` 等价）。
    pub(crate) fn parse(raw: &str) -> Option<Self> {
        let normalized: String = raw
            .trim()
            .chars()
            .filter(|c| *c != '-' && *c != '_')
            .flat_map(char::to_lowercase)
            .collect();
        match normalized.as_str() {
            "comps" => Some(Self::Comps),
            "compdetail" => Some(Self::CompDetail),
            "champions" => Some(Self::Champions),
            "championdetail" => Some(Self::ChampionDetail),
            "augments" => Some(Self::Augments),
            "itemsguide" => Some(Self::ItemsGuide),
            "itemstats" => Some(Self::ItemStats),
            "itemdetail" => Some(Self::ItemDetail),
            _ => None,
        }
    }

    pub(crate) fn module(self) -> &'static str {
        match self {
            Self::Comps => MODULE_COMPS,
            Self::CompDetail => MODULE_COMP_DETAIL,
            Self::Champions => MODULE_CHAMPIONS,
            Self::ChampionDetail => MODULE_CHAMPION_DETAIL,
            Self::Augments => MODULE_AUGMENTS,
            Self::ItemsGuide => MODULE_ITEMS_GUIDE,
            Self::ItemStats => MODULE_ITEM_STATS,
            Self::ItemDetail => MODULE_ITEM_DETAIL,
        }
    }

    /// 与抓取命令一致的缓存键；详情类 kind 缺实体 id 时返回 None（视为无缓存）。
    pub(crate) fn key(
        self,
        id: Option<&str>,
        region: &str,
        tier: &str,
        window: &str,
    ) -> Option<String> {
        let id = id.map(str::trim).filter(|s| !s.is_empty());
        match self {
            Self::Comps => Some(comps_cache_key(region, tier, window)),
            Self::CompDetail => Some(comp_detail_cache_key(id?, region, tier, window)),
            Self::Champions => Some(champions_cache_key(region)),
            Self::ChampionDetail => Some(champion_detail_cache_key(id?, region, tier)),
            Self::Augments => Some(augments_cache_key()),
            Self::ItemsGuide => Some(items_guide_cache_key()),
            Self::ItemStats => Some(item_stats_cache_key(region, tier)),
            Self::ItemDetail => Some(item_detail_cache_key(id?, region, tier)),
        }
    }
}

/// 只读本地缓存（不联网、不触发抓取）：命中返回带 `cache.fromCache = true` 与
/// `cachedAt` 的 payload，未命中返回 None。
pub(crate) fn read_cached_payload(
    db_path: &Path,
    kind: CacheKind,
    id: Option<&str>,
    region: &str,
    tier: &str,
    window: &str,
) -> Option<Value> {
    let key = kind.key(id, region, tier, window)?;
    let entry = read_cache(db_path, kind.module(), &key)?;
    Some(attach_cache(entry.payload, true, Some(&entry.cached_at)))
}

/// `opgg_read_cache` 的完整逻辑（kind 解析 + 参数归一化 + 只读缓存），
/// 供命令与注入目录的单元测试共用。
pub(crate) fn read_cache_at(
    db_path: &Path,
    kind: &str,
    id: Option<&str>,
    region: Option<&str>,
    tier: Option<&str>,
    window: Option<&str>,
) -> Result<Option<Value>, String> {
    let kind = CacheKind::parse(kind).ok_or_else(|| format!("未知的缓存类型 kind={kind}"))?;
    let region = normalize_param(region.map(str::to_string), DEFAULT_REGION);
    let tier = normalize_param(tier.map(str::to_string), DEFAULT_TIER);
    let window = normalize_param(window.map(str::to_string), DEFAULT_WINDOW);
    Ok(read_cached_payload(
        db_path, kind, id, &region, &tier, &window,
    ))
}

// ---------------------------------------------------------------------------
// 各命令加载流程（缓存 + 抓取 + 归一化）
// ---------------------------------------------------------------------------

pub(crate) async fn load_comps_at(
    db_path: &Path,
    region: &str,
    tier: &str,
    window: &str,
) -> Result<Value, String> {
    let key = comps_cache_key(region, tier, window);
    let url = format!("{BASE_URL}/comps");
    let query = [("region", region), ("tier", tier), ("window", window)];
    fetch_with_cache(db_path, MODULE_COMPS, &key, "抓取阵容列表", async {
        let body = fetch_rsc(&url, &query).await?;
        let doc = FlightDoc::parse(&body);
        let payload = extract_comps_payload(&doc)?;
        normalize_comps_payload(&payload, region, tier, window)
    })
    .await
}

pub(crate) async fn load_comp_detail_at(
    db_path: &Path,
    deck_id: &str,
    region: &str,
    tier: &str,
    window: &str,
) -> Result<Value, String> {
    let key = comp_detail_cache_key(deck_id, region, tier, window);
    let url = format!("{BASE_URL}/comps");
    let query = [
        ("region", region),
        ("tier", tier),
        ("window", window),
        ("deckId", deck_id),
    ];
    fetch_with_cache(db_path, MODULE_COMP_DETAIL, &key, "抓取阵容详情", async {
        let body = fetch_rsc(&url, &query).await?;
        if is_flight_not_found(&body) {
            return Err(format!("未找到该阵容（deckId={deck_id}）"));
        }
        let doc = FlightDoc::parse(&body);
        let raw = extract_comp_detail(&doc)?;
        normalize_comp_detail(raw, deck_id, region, tier, window)
    })
    .await
}

pub(crate) async fn load_champions_at(db_path: &Path, region: &str) -> Result<Value, String> {
    let key = champions_cache_key(region);
    let url = format!("{BASE_URL}/champion");
    let query = [("region", region)];
    fetch_with_cache(db_path, MODULE_CHAMPIONS, &key, "抓取英雄列表", async {
        let body = fetch_rsc(&url, &query).await?;
        if is_flight_not_found(&body) {
            return Err("未找到英雄列表数据".to_string());
        }
        let doc = FlightDoc::parse(&body);
        let data = extract_tab_data(&doc, &is_champions_tab_data, "英雄列表")?;
        normalize_champions_data(&data, region)
    })
    .await
}

pub(crate) async fn load_champion_detail_at(
    db_path: &Path,
    champion_key: &str,
    region: &str,
    tier: &str,
) -> Result<Value, String> {
    let key = champion_detail_cache_key(champion_key, region, tier);
    let url = champion_detail_url(champion_key)?;
    let query = [("region", region), ("tier", tier)];
    fetch_with_cache(
        db_path,
        MODULE_CHAMPION_DETAIL,
        &key,
        "抓取英雄详情",
        async {
            let body = fetch_rsc(&url, &query).await?;
            if is_flight_not_found(&body) {
                return Err(format!("未找到该英雄（championKey={champion_key}）"));
            }
            let doc = FlightDoc::parse(&body);
            let detail = extract_champion_detail(&doc)?;
            normalize_champion_detail(&detail, champion_key, region, tier)
        },
    )
    .await
}

pub(crate) async fn load_augments_at(db_path: &Path) -> Result<Value, String> {
    let key = augments_cache_key();
    let url = format!("{BASE_URL}/augments");
    fetch_with_cache(db_path, MODULE_AUGMENTS, &key, "抓取强化符文", async {
        let body = fetch_rsc(&url, &[]).await?;
        if is_flight_not_found(&body) {
            return Err("未找到强化符文数据".to_string());
        }
        let doc = FlightDoc::parse(&body);
        let data = extract_tab_data(&doc, &is_augments_tab_data, "强化符文")?;
        normalize_augments_data(&data)
    })
    .await
}

pub(crate) async fn load_items_guide_at(db_path: &Path) -> Result<Value, String> {
    let key = items_guide_cache_key();
    let url = ITEMS_GUIDE_URL.to_string();
    fetch_with_cache(db_path, MODULE_ITEMS_GUIDE, &key, "抓取装备图鉴", async {
        let body = fetch_rsc(&url, &[]).await?;
        if is_flight_not_found(&body) {
            return Err("未找到装备图鉴数据".to_string());
        }
        let doc = FlightDoc::parse(&body);
        let data = extract_tab_data(&doc, &is_items_guide_data, "装备图鉴")?;
        normalize_items_guide_data(&data)
    })
    .await
}

pub(crate) async fn load_item_stats_at(
    db_path: &Path,
    region: &str,
    tier: &str,
) -> Result<Value, String> {
    let key = item_stats_cache_key(region, tier);
    let url = format!("{BASE_URL}/item");
    let query = [("region", region), ("tier", tier)];
    fetch_with_cache(db_path, MODULE_ITEM_STATS, &key, "抓取装备统计", async {
        let body = fetch_rsc(&url, &query).await?;
        if is_flight_not_found(&body) {
            return Err("未找到装备统计数据".to_string());
        }
        let doc = FlightDoc::parse(&body);
        let data = extract_tab_data(&doc, &is_item_stats_data, "装备统计")?;
        normalize_item_stats_data(&data, region, tier)
    })
    .await
}

/// 解析装备详情 flight 文本（先识别 404 flight，再提取 `detail` 并归一化）。
pub(crate) fn parse_item_detail_body(
    body: &str,
    item_key: &str,
    region: &str,
    tier: &str,
) -> Result<Value, String> {
    if is_flight_not_found(body) {
        return Err(format!("未找到该装备（itemKey={item_key}）"));
    }
    let doc = FlightDoc::parse(body);
    let raw = extract_item_detail(&doc)?;
    normalize_item_detail(&raw, item_key, region, tier)
}

/// 用给定 flight 响应 future 组装装备详情加载（缓存键 `item-detail:{itemKey}:{region}:{tier}`）；
/// 供 `load_item_detail_at` 与离线单元测试共用（测试注入 fixture / 404 / 失败，不触碰网络与真实缓存）。
pub(crate) async fn load_item_detail_with_body<Fut>(
    db_path: &Path,
    item_key: &str,
    region: &str,
    tier: &str,
    body_fut: Fut,
) -> Result<Value, String>
where
    Fut: Future<Output = Result<String, String>>,
{
    let key = item_detail_cache_key(item_key, region, tier);
    fetch_with_cache(db_path, MODULE_ITEM_DETAIL, &key, "抓取装备详情", async {
        let body = body_fut.await?;
        parse_item_detail_body(&body, item_key, region, tier)
    })
    .await
}

pub(crate) async fn load_item_detail_at(
    db_path: &Path,
    item_key: &str,
    region: &str,
    tier: &str,
) -> Result<Value, String> {
    let url = item_detail_url(item_key)?;
    let query = [("region", region), ("tier", tier)];
    load_item_detail_with_body(db_path, item_key, region, tier, fetch_rsc(&url, &query)).await
}
