/**
 * 装备排行（opgg_item_stats）纯逻辑：4 分类 / 4 排序字段 / ≥1000 场排名门槛。
 * 不依赖 React / DOM / 网络。
 */
import type { ItemStat, ItemStatChampion } from '../../types';
import { asArray, asNumber, asText } from '../../lib/format';
import { itemCategoryLabel } from '../../lib/labels';
import { normCategory } from './itemCraftLogic';

export type RankCategoryKey = 'core' | 'artifact' | 'radiant' | 'emblem';

export interface RankCategory {
  key: RankCategoryKey;
  label: string;
}

/** 参与排名的场次门槛：totalCount ≥ 1000 才有排名序号；不足者为「低样本」。 */
export const MIN_RANK_GAMES = 1000;

/** 装备页段位默认值：ALL（全部段位）。 */
export const DEFAULT_ITEM_TIER = 'ALL';

/** 默认分类：成装（对齐 op.gg item?category=core）。 */
export const DEFAULT_RANK_CATEGORY: RankCategoryKey = 'core';

/** 排行视图 4 个分类（对齐 op.gg item：成装 core → 神器 artifact → 光明装备 radiant → 纹章 emblem）。 */
export const RANK_CATEGORIES: readonly RankCategory[] = [
  { key: 'core', label: itemCategoryLabel('core') },
  { key: 'artifact', label: itemCategoryLabel('artifact') },
  { key: 'radiant', label: itemCategoryLabel('radiant') },
  { key: 'emblem', label: itemCategoryLabel('emblem') },
];

export type RankSortKey = 'avgPlacement' | 'winRate' | 'top4Rate' | 'totalCount';
export type RankSortDir = 'asc' | 'desc';

export interface RankSortOption {
  key: RankSortKey;
  label: string;
}

/** 可选排序字段（顺序：平均名次 / 胜率 / 前四率 / 场次）。 */
export const RANK_SORT_OPTIONS: readonly RankSortOption[] = [
  { key: 'avgPlacement', label: '平均名次' },
  { key: 'winRate', label: '胜率' },
  { key: 'top4Rate', label: '前四率' },
  { key: 'totalCount', label: '场次' },
];

export const DEFAULT_RANK_SORT_KEY: RankSortKey = 'avgPlacement';

/** 默认排序方向：平均名次升序（越低越好），胜率 / 前四率 / 场次降序（越高越好）。 */
export function defaultDirFor(key: RankSortKey): RankSortDir {
  return key === 'avgPlacement' ? 'asc' : 'desc';
}

/** 排序字段归一：未知值回退默认 avgPlacement。 */
export function normalizeRankSortKey(raw: unknown): RankSortKey {
  const k = asText(raw).trim();
  for (let i = 0; i < RANK_SORT_OPTIONS.length; i += 1) {
    if (RANK_SORT_OPTIONS[i].key === k) return RANK_SORT_OPTIONS[i].key;
  }
  return DEFAULT_RANK_SORT_KEY;
}

/** 排序方向归一：仅 asc / desc 有效，缺省或未知回退该字段默认方向。 */
export function normalizeRankSortDir(
  raw: unknown,
  key: RankSortKey = DEFAULT_RANK_SORT_KEY,
): RankSortDir {
  const d = asText(raw).trim().toLowerCase();
  if (d === 'asc' || d === 'desc') return d;
  return defaultDirFor(key);
}

/** 规范化分类 key：trim + 小写；未知/空回退默认分类「成装」（core）。 */
export function findRankCategory(key: unknown): RankCategory {
  const k = asText(key).trim().toLowerCase();
  for (let i = 0; i < RANK_CATEGORIES.length; i += 1) {
    const c = RANK_CATEGORIES[i];
    if (c.key === k) return c;
  }
  return RANK_CATEGORIES[0];
}

export type StatInput = Partial<ItemStat> | null | undefined;

/** 排行榜分类入参宽松类型（champions 允许脏条目）。 */
export interface LooseStatItem extends Partial<Omit<ItemStat, 'champions'>> {
  champions?: readonly (ItemStatChampion | null | undefined)[];
}

function isStatObject(it: unknown): it is ItemStat {
  return !!it && typeof it === 'object';
}

/** 按分类过滤（normCategory 精确匹配；仅 4 个排行分类，其他类别不进入排行）。 */
export function rankItemsByCategory(
  statsItems: readonly (ItemStat | null | undefined)[] | null | undefined,
  category: unknown,
): ItemStat[] {
  const cat = asText(category).trim().toLowerCase();
  const valid = asArray<ItemStat | null | undefined>(statsItems).filter(isStatObject);
  return valid.filter((it) => normCategory(it.category) === cat);
}

/** 排行名次值：totalCount > 0 且 avgPlacement > 0 且有限才有效，否则 Infinity（排最后）。 */
export function statsPlacementRank(item: StatInput): number {
  const avg = asNumber(item && item.avgPlacement, 0);
  const total = asNumber(item && item.totalCount, 0);
  if (!(total > 0) || !(avg > 0) || !Number.isFinite(avg)) return Number.POSITIVE_INFINITY;
  return avg;
}

/** 是否达到排名门槛：totalCount ≥ MIN_RANK_GAMES（1000）。 */
export function isRankEligible(item: StatInput): boolean {
  return asNumber(item && item.totalCount, 0) >= MIN_RANK_GAMES;
}

/** 所选排序字段的数值：avgPlacement 需 > 0、totalCount 需 ≥ 0、率值需有限；无效返回 NaN。 */
function sortMetric(item: StatInput, key: RankSortKey): number {
  if (!item || typeof item !== 'object') return Number.NaN;
  const n = asNumber(item[key], Number.NaN);
  if (!Number.isFinite(n)) return Number.NaN;
  if (key === 'avgPlacement') return n > 0 ? n : Number.NaN;
  if (key === 'totalCount') return n >= 0 ? n : Number.NaN;
  return n;
}

/**
 * 装备排行比较：
 * - 所选字段按 dir 排序，无效值无论方向均排最后；
 * - 并列：totalCount 降序 → name zh-CN 升序。
 */
export function compareItemStatsRank(
  a: StatInput,
  b: StatInput,
  key: RankSortKey = DEFAULT_RANK_SORT_KEY,
  dir: RankSortDir = defaultDirFor(key),
): number {
  const va = sortMetric(a, key);
  const vb = sortMetric(b, key);
  const aValid = !Number.isNaN(va);
  const bValid = !Number.isNaN(vb);
  if (aValid !== bValid) return aValid ? -1 : 1;
  if (aValid && va !== vb) {
    const asc = va < vb ? -1 : 1;
    return dir === 'asc' ? asc : -asc;
  }
  const ca = asNumber(a && a.totalCount, 0);
  const cb = asNumber(b && b.totalCount, 0);
  if (ca !== cb) return cb - ca;
  return asText(a && a.name).localeCompare(asText(b && b.name), 'zh-CN');
}

export interface RankedStatItem {
  item: ItemStat;
  rank: number;
}

export interface RankItemsOptions {
  category?: unknown;
  sortKey?: unknown;
  sortDir?: unknown;
}

export interface RankItemsResult {
  category: RankCategory;
  sortKey: RankSortKey;
  sortDir: RankSortDir;
  /** totalCount ≥ 1000 的条目：按所选字段排序，rank 从 1 连续编号（前三高亮用） */
  ranked: RankedStatItem[];
  /** totalCount < 1000 的低样本条目：不参与排名（无 rank），排在 ranked 之后（同比较器排序） */
  unranked: ItemStat[];
  /** 当前分类下条目总数（= ranked.length + unranked.length） */
  total: number;
}

/**
 * 装备排行核心：分类过滤 → 按 ≥1000 场拆分为 ranked / unranked → 各自按所选字段与方向排序。
 * ranked 有连续 rank（1..N）；unranked 不编号，由展示层标「低样本」排在 ranked 之后。
 */
export function rankItems(
  statsItems: readonly (ItemStat | null | undefined)[] | null | undefined,
  options: RankItemsOptions = {},
): RankItemsResult {
  const category = findRankCategory(options.category);
  const sortKey = normalizeRankSortKey(options.sortKey);
  const sortDir = normalizeRankSortDir(options.sortDir, sortKey);
  const inCategory = rankItemsByCategory(statsItems, category.key);
  const cmp = (a: StatInput, b: StatInput): number => compareItemStatsRank(a, b, sortKey, sortDir);
  const eligible: ItemStat[] = [];
  const lowSample: ItemStat[] = [];
  inCategory.forEach((it) => {
    if (isRankEligible(it)) eligible.push(it);
    else lowSample.push(it);
  });
  eligible.sort(cmp);
  lowSample.sort(cmp);
  return {
    category,
    sortKey,
    sortDir,
    ranked: eligible.map((item, index) => ({ item, rank: index + 1 })),
    unranked: lowSample,
    total: inCategory.length,
  };
}

/** 4 个排行分类各自条目数。 */
export function countRankCategories(
  statsItems: readonly (ItemStat | null | undefined)[] | null | undefined,
): Record<RankCategoryKey, number> {
  const counts: Record<RankCategoryKey, number> = {
    core: 0,
    artifact: 0,
    radiant: 0,
    emblem: 0,
  };
  RANK_CATEGORIES.forEach((c) => {
    counts[c.key] = rankItemsByCategory(statsItems, c.key).length;
  });
  return counts;
}

/** 可选 top 英雄：取 item.champions 中 totalCount 最高的一项（并列保留原顺序靠前项）。 */
export function topStatChampion(item: LooseStatItem | null | undefined): ItemStatChampion | null {
  const list = asArray<ItemStatChampion | null | undefined>(item && item.champions).filter(
    (c): c is ItemStatChampion => !!(c && typeof c === 'object'),
  );
  if (!list.length) return null;
  return list
    .slice()
    .sort((a, b) => asNumber(b.totalCount, 0) - asNumber(a.totalCount, 0))[0];
}
