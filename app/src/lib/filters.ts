/**
 * 筛选条件默认值与 key 组合（与旧版 store 的 resolveFilters / filtersKey 行为一致）。
 */
import type { CompFilters } from '../types';
import { TIER_VALUES } from '../pages/comps/compOptions';

/** 默认筛选条件：region=global、tier=EMERALD+、window=72；未带 version/runId 即最新补丁。 */
export const DEFAULT_FILTERS = Object.freeze({
  region: 'global',
  tier: 'EMERALD+',
  window: '72',
} as const);

/** 合法段位集合：与所有段位下拉共用 compOptions.TIER_VALUES（含 ALL），避免两处维护。 */
const TIER_VALUE_SET: ReadonlySet<string> = new Set(TIER_VALUES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** 取文本：null/undefined 或 trim 后为空 → fallback；其余为 String(value).trim()。 */
function pickText(value: unknown, fallback: string): string {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim();
  return text === '' ? fallback : text;
}

/** region 容错：空/空白回退默认 'global'（只 trim，不改大小写）。 */
export function pickRegion(region?: unknown): string {
  return pickText(region, DEFAULT_FILTERS.region);
}

/** tier 容错：空/空白或不在合法段位集合内 → 回退默认 'EMERALD+'（大小写不敏感，保留原文本大小写）。 */
export function pickTier(tier?: unknown): string {
  const text = pickText(tier, DEFAULT_FILTERS.tier);
  return TIER_VALUE_SET.has(text.toUpperCase()) ? text : DEFAULT_FILTERS.tier;
}

/** 取可选文本：null/undefined 或 trim 后为空 → ''；其余为 String(value).trim()。 */
function pickOptionalText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/**
 * 把（可能残缺的）筛选对象补齐默认值并 trim；非法 tier 回退默认值。
 * region / tier / window 始终返回；version / runId（历史补丁）仅在非空时返回，
 * 缺省即「最新补丁」（未知字段丢弃）。
 */
export function resolveFilters(input?: unknown): CompFilters {
  const p: Record<string, unknown> = isRecord(input) ? input : {};
  const version = pickOptionalText(p.version);
  const runId = pickOptionalText(p.runId);
  return {
    region: pickText(p.region, DEFAULT_FILTERS.region),
    tier: pickTier(p.tier),
    window: pickText(p.window, DEFAULT_FILTERS.window),
    ...(version ? { version } : {}),
    ...(runId ? { runId } : {}),
  };
}

/**
 * 筛选 key：region|tier|window（先补齐默认值与 trim 再组合）。
 * 选中历史补丁时追加 |version|runId，最新补丁保持原 key 不变。
 */
export function filtersKey(filters?: unknown): string {
  const f = resolveFilters(filters);
  const base = `${f.region}|${f.tier}|${f.window}`;
  const version = f.version ?? '';
  const runId = f.runId ?? '';
  return version || runId ? `${base}|${version}|${runId}` : base;
}
