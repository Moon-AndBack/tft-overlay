use serde_json::Value;

use crate::db;

use super::helpers::{normalize_optional_param, normalize_param};
use super::loaders::{
    load_augments_at, load_champion_detail_at, load_champions_at, load_comp_detail_at,
    load_comps_at, load_item_detail_at, load_item_stats_at, load_items_guide_at, read_cache_at,
};
use super::{DEFAULT_REGION, DEFAULT_TIER, DEFAULT_WINDOW};
// ---------------------------------------------------------------------------
// Tauri 命令（命令名 / 参数名与 docs/api-contract.md 保持一致）
// ---------------------------------------------------------------------------

/// 获取阵容排行列表。
///
/// - JS 调用：`invoke('opgg_comps', { region, tier, window, version, runId })`（参数均可省略）
/// - `version` / `runId`：可选补丁筛选（传 `meta.patches[]` 对应字段）；省略 = 最新补丁
/// - 返回：`{ comps: Comp[], meta: CompsMeta, cache: CacheInfo }`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_comps(
    region: Option<String>,
    tier: Option<String>,
    window: Option<String>,
    version: Option<String>,
    run_id: Option<String>,
) -> Result<Value, String> {
    let region = normalize_param(region, DEFAULT_REGION);
    let tier = normalize_param(tier, DEFAULT_TIER);
    let window = normalize_param(window, DEFAULT_WINDOW);
    let version = normalize_optional_param(version);
    let run_id = normalize_optional_param(run_id);
    load_comps_at(
        &db::db_path(),
        &region,
        &tier,
        &window,
        version.as_deref(),
        run_id.as_deref(),
    )
    .await
}

/// 获取单个阵容详情（含站位）。
///
/// - JS 调用：`invoke('opgg_comp_detail', { deckId, region, tier, window, version, runId })`
/// - `deckId` 即 `opgg_comps` 返回的 `Comp.id`
/// - `version` / `runId`：可选补丁筛选；省略 = 最新补丁
/// - 返回：`{ comp: Comp, positioning: Positioning, meta: CompsMeta, cache: CacheInfo }`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_comp_detail(
    deck_id: String,
    region: Option<String>,
    tier: Option<String>,
    window: Option<String>,
    version: Option<String>,
    run_id: Option<String>,
) -> Result<Value, String> {
    let deck_id = deck_id.trim();
    if deck_id.is_empty() {
        return Err("deckId 不能为空".to_string());
    }
    let region = normalize_param(region, DEFAULT_REGION);
    let tier = normalize_param(tier, DEFAULT_TIER);
    let window = normalize_param(window, DEFAULT_WINDOW);
    let version = normalize_optional_param(version);
    let run_id = normalize_optional_param(run_id);
    load_comp_detail_at(
        &db::db_path(),
        deck_id,
        &region,
        &tier,
        &window,
        version.as_deref(),
        run_id.as_deref(),
    )
    .await
}

/// 获取英雄排行列表。
///
/// - JS 调用：`invoke('opgg_champions', { region })`（`region` 可省略）
/// - 返回：`{ champions: Champion[], meta: ChampionMeta, cache: CacheInfo }`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_champions(region: Option<String>) -> Result<Value, String> {
    let region = normalize_param(region, DEFAULT_REGION);
    load_champions_at(&db::db_path(), &region).await
}

/// 获取单个英雄详情（统计、装备搭配、单件装备数据）。
///
/// - JS 调用：`invoke('opgg_champion_detail', { championKey, region, tier })`
/// - 返回：`{ champion, stats, builds, singleItems, meta, cache }`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_champion_detail(
    champion_key: String,
    region: Option<String>,
    tier: Option<String>,
) -> Result<Value, String> {
    let champion_key = champion_key.trim();
    if champion_key.is_empty() {
        return Err("championKey 不能为空".to_string());
    }
    let region = normalize_param(region, DEFAULT_REGION);
    let tier = normalize_param(tier, DEFAULT_TIER);
    load_champion_detail_at(&db::db_path(), champion_key, &region, &tier).await
}

/// 获取强化符文梯度列表。
///
/// - JS 调用：`invoke('opgg_augments')`
/// - 返回：`{ augments: Augment[], meta: SimpleMeta, cache: CacheInfo }`
#[tauri::command]
pub async fn opgg_augments() -> Result<Value, String> {
    load_augments_at(&db::db_path()).await
}

/// 获取装备图鉴（含合成关系与基础装备子集）。
///
/// - JS 调用：`invoke('opgg_items_guide')`
/// - 返回：`{ items: Item[], components: Item[], meta: SimpleMeta, cache: CacheInfo }`
#[tauri::command]
pub async fn opgg_items_guide() -> Result<Value, String> {
    load_items_guide_at(&db::db_path()).await
}

/// 获取装备统计（装备排行及各装备的适配英雄统计）。
///
/// - JS 调用：`invoke('opgg_item_stats', { region, tier })`（两个参数均可省略）
/// - 返回：`{ items: ItemStat[], meta: ItemStatsMeta, cache: CacheInfo }`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_item_stats(
    region: Option<String>,
    tier: Option<String>,
) -> Result<Value, String> {
    let region = normalize_param(region, DEFAULT_REGION);
    let tier = normalize_param(tier, DEFAULT_TIER);
    load_item_stats_at(&db::db_path(), &region, &tier).await
}

/// 获取装备详情（装备基础信息、统计摘要与全量适配英雄排行）。
///
/// - JS 调用：`invoke('opgg_item_detail', { itemKey, region, tier })`（region/tier 可省略）
/// - 返回：`{ itemKey, item, stats, champions, meta, cache }`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_item_detail(
    item_key: String,
    region: Option<String>,
    tier: Option<String>,
) -> Result<Value, String> {
    let item_key = item_key.trim();
    if item_key.is_empty() {
        return Err("InvalidArg: itemKey 不能为空".to_string());
    }
    let region = normalize_param(region, DEFAULT_REGION);
    let tier = normalize_param(tier, DEFAULT_TIER);
    load_item_detail_at(&db::db_path(), item_key, &region, &tier).await
}

/// 只读本地缓存（不联网、不触发抓取）：前端先用旧数据渲染，再调用抓取命令刷新。
///
/// - JS 调用：`invoke('opgg_read_cache', { kind, id, region, tier, window, version, runId })`
/// - `kind`：`comps` / `compDetail` / `champions` / `championDetail` / `augments` /
///   `itemsGuide` / `itemStats` / `itemDetail`（忽略大小写与 `-`/`_` 分隔）
/// - `id`：`compDetail` 的 deckId、`championDetail` 的 championKey、`itemDetail` 的 itemKey；
///   其它 kind 忽略；详情类 kind 缺失 id 时视为无缓存
/// - `region` / `tier` / `window`：与对应数据命令相同（省略时 global / PLATINUM+ / 72）
/// - `version` / `runId`：阵容类 kind 的可选补丁筛选，需与 `opgg_comps` / `opgg_comp_detail` 一致
/// - 返回：命中时为该数据命令的 payload（`cache: { fromCache: true, cachedAt }`），
///   未命中为 `null`；未知 kind 返回中文 `Err`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_read_cache(
    kind: String,
    id: Option<String>,
    region: Option<String>,
    tier: Option<String>,
    window: Option<String>,
    version: Option<String>,
    run_id: Option<String>,
) -> Result<Option<Value>, String> {
    read_cache_at(
        &db::db_path(),
        &kind,
        id.as_deref(),
        region.as_deref(),
        tier.as_deref(),
        window.as_deref(),
        version.as_deref(),
        run_id.as_deref(),
    )
}
