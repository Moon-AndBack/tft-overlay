/**
 * 适配英雄区块纯逻辑（数据源为 opgg_item_detail）：
 * - itemDetailSourceText(itemKey)：来源行固定文案
 * - itemDetailCacheHint(cache, meta)：缓存提示（fromCache → 离线缓存；否则 更新于）
 * - resolveMcpChampion(entry, lookup)：解析英雄展示信息（缺失回退 characterId + 占位）
 */
import { asText, formatDateTime } from './format';
import { costClassFor, normalizeCost } from './cost';
import { unlockOf, unlockText } from './unlock';

/** 来源行前缀（opgg_item_detail）。 */
export const ITEM_DETAIL_SOURCE_PREFIX = '数据来源：op.gg 装备详情';

/** 来源行文案：`数据来源：op.gg 装备详情 · meta-trends/item/{itemKey}`。 */
export function itemDetailSourceText(itemKey: unknown): string {
  const key = asText(itemKey).trim();
  return key ? `${ITEM_DETAIL_SOURCE_PREFIX} · meta-trends/item/${key}` : ITEM_DETAIL_SOURCE_PREFIX;
}

/** 缓存提示。 */
export interface DetailCacheHint {
  fromCache: boolean;
  text: string;
}

/** 宽松 cache 入参（CacheInfo 可直接赋值）。 */
export interface DetailCacheLike {
  fromCache?: unknown;
  cachedAt?: unknown;
}

/** 宽松 meta 入参（ItemDetailMeta 可直接赋值；fetchedAt 仅作历史回退）。 */
export interface DetailMetaLike {
  version?: unknown;
  region?: unknown;
  tier?: unknown;
  season?: unknown;
  fetchedAt?: unknown;
}

/** 按英雄 key 查找缓存的回调（对应 store.lookupChampion）。 */
export type McpChampionLookup = (key: string) => unknown;

/** 解析后的英雄展示信息（缺失时回退 characterId + 占位）。 */
export interface ResolvedMcpChampion {
  id: string;
  name: string;
  imageUrl: string;
  cost: number;
  costClass: string;
  unlock: string[];
  unlockText: string;
  matched: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/**
 * 装备详情缓存提示文案：
 * - cache.fromCache 为真 → fromCache:true，文案 `离线缓存[ · 缓存于 {cachedAt 本地时间}]`；
 * - 否则优先 cache.cachedAt、其次 meta.fetchedAt（历史数据兼容）→ `更新于 {本地时间}`；两者都无则 text 为 ''。
 */
export function itemDetailCacheHint(
  cache: DetailCacheLike | null | undefined,
  meta?: DetailMetaLike | null,
): DetailCacheHint {
  const c = cache !== null && typeof cache === 'object' ? cache : null;
  const m = meta !== null && typeof meta === 'object' ? meta : null;
  const cachedAtRaw = c && asText(c.cachedAt) ? asText(c.cachedAt) : '';
  const fetchedAtRaw = m && asText(m.fetchedAt) ? asText(m.fetchedAt) : '';
  if (c && c.fromCache) {
    return {
      fromCache: true,
      text: '离线缓存' + (cachedAtRaw ? ' · 缓存于 ' + formatDateTime(cachedAtRaw) : ''),
    };
  }
  const at = cachedAtRaw || fetchedAtRaw;
  return { fromCache: false, text: at ? '更新于 ' + formatDateTime(at) : '' };
}

/**
 * 解析适配英雄条目（带 characterId 的对象或 characterId 字符串）：
 * 用 lookup(trim 后的 characterId) 解析 name / imageUrl / cost / unlock；
 * 查不到时 name 回退 characterId（再空则 '未知英雄'）、imageUrl ''、costClass ''、unlock []、matched false。
 * 注：opgg_item_detail 条目自带 name/imageUrl 时，由调用方优先使用；本函数负责缓存命中的费用色与解锁信息。
 */
export function resolveMcpChampion(entry: unknown, lookup?: McpChampionLookup): ResolvedMcpChampion {
  let id = '';
  if (typeof entry === 'string') {
    id = asText(entry).trim();
  } else if (isRecord(entry)) {
    id = asText(entry.characterId).trim();
  }

  let champ: unknown = null;
  if (id && typeof lookup === 'function') {
    try {
      champ = lookup(id);
    } catch {
      champ = null;
    }
  }
  const c = isRecord(champ) ? champ : null;
  const name = (c ? asText(c.name) : '') || id || '未知英雄';
  const imageUrl = c ? asText(c.imageUrl) : '';
  const cost = normalizeCost(c ? c.cost : undefined);
  const costClass = costClassFor(c);
  const unlock = unlockOf(c, undefined, lookup);

  return {
    id,
    name,
    imageUrl,
    cost,
    costClass,
    unlock,
    unlockText: unlockText(unlock),
    matched: !!champ,
  };
}
