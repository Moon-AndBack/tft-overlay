use serde_json::Value;

use super::cache::load_item_champions_at;
// ---------------------------------------------------------------------------
// Tauri 命令
// ---------------------------------------------------------------------------

/// 获取适配某件装备的英雄统计排行（op.gg 官方 MCP `tft_list_champions_for_item`）。
///
/// - JS 调用：`invoke('opgg_item_champions', { itemKey })`
/// - 返回：`{ itemKey, champions: [{ characterId, totalCount, winCount, top4Count, winRate, top4Rate, avgPlacement }],
///   meta: { source: "opgg-mcp", fetchedAt }, cache: { fromCache, cachedAt } }`
#[tauri::command(rename_all = "camelCase")]
pub async fn opgg_item_champions(item_key: String) -> Result<Value, String> {
    let item_key = item_key.trim();
    if item_key.is_empty() {
        return Err("InvalidArg: itemKey 不能为空".to_string());
    }
    load_item_champions_at(&crate::db::db_path(), item_key).await
}
