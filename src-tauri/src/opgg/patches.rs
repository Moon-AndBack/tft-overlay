//! 补丁筛选选项（`meta.patches`）：来自 op.gg `metadata.currentPatch` / `active` / `archives`。

use std::collections::HashSet;

use serde_json::{json, Value};

use super::helpers::{array_slice, non_empty_str};

/// 单条补丁选项 `{patch, version, runId, active}`：
/// - `patch`：源 `patch`（如 "19.2b"）；
/// - `version`：源 `artifactVersion`（请求时作为 `version` 参数）；
/// - `runId`：源 `runId`（请求时作为 `runId` 参数）；
/// - `active`：是否为当前激活补丁。
///
/// 非对象或三个来源字段全缺失的条目返回 None；字段缺失时为 null。
fn patch_option(entry: &Value, active: bool) -> Option<Value> {
    if !entry.is_object() {
        return None;
    }
    let patch = non_empty_str(entry, "patch");
    let version = non_empty_str(entry, "artifactVersion");
    let run_id = non_empty_str(entry, "runId");
    if patch.is_none() && version.is_none() && run_id.is_none() {
        return None;
    }
    Some(json!({
        "patch": patch,
        "version": version,
        "runId": run_id,
        "active": active,
    }))
}

fn identity(entry: &Value) -> (Option<String>, Option<String>, Option<String>) {
    (
        non_empty_str(entry, "patch"),
        non_empty_str(entry, "artifactVersion"),
        non_empty_str(entry, "runId"),
    )
}

/// 解析 `metadata` 中的补丁筛选选项：`active` 条目在前，`archives` 按源顺序跟随；
/// 完全相同的 `(patch, version, runId)` 去重；`active` 标记按 `metadata.active` 的
/// `artifactVersion + runId` 或 `currentPatch` 匹配。metadata 缺失/非对象返回 `[]`。
pub(crate) fn normalize_patch_options(metadata: Option<&Value>) -> Vec<Value> {
    let Some(metadata) = metadata.filter(|m| m.is_object()) else {
        return Vec::new();
    };
    let current_patch = metadata
        .get("currentPatch")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let active_entry = metadata.get("active").filter(|v| v.is_object());
    let active_identity = active_entry.map(identity);
    // active 条目带完整 artifactVersion + runId 时以它为准；否则才用 currentPatch 兜底标记。
    let has_active_identity = matches!(&active_identity, Some((_, Some(_), Some(_))));

    let mut options = Vec::new();
    let mut seen = HashSet::new();
    let mut push = |entry: &Value, active: bool| {
        let key = identity(entry);
        if key == (None, None, None) || !seen.insert(key) {
            return;
        }
        if let Some(option) = patch_option(entry, active) {
            options.push(option);
        }
    };

    if let Some(active) = active_entry {
        push(active, true);
    }
    for entry in array_slice(metadata.get("archives")) {
        let patch_matches = !has_active_identity
            && non_empty_str(entry, "patch")
                .map(|patch| Some(&patch) == current_patch.as_ref())
                .unwrap_or(false);
        let identity_matches = match &active_identity {
            Some((_, Some(version), Some(run_id))) => {
                non_empty_str(entry, "artifactVersion").as_ref() == Some(version)
                    && non_empty_str(entry, "runId").as_ref() == Some(run_id)
            }
            _ => false,
        };
        push(entry, patch_matches || identity_matches);
    }
    options
}
