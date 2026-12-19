/**
 * 阵容列表的纯逻辑：搜索匹配、按 Tier 分组（组内按 rank 升序）、按 id 查找、统计 tile 列表。
 * 与旧版 comps 页及 components 的 compStatsGrid 对齐。
 */
import type { Comp, TierKey } from '../types';
import { asArray, asText, fixed, int, pct } from './format';
import { tierKey } from './tier';

/** 分组键：S..D 或未分级 'none'。 */
export type CompTierGroupKey = TierKey | 'none';

/** 按 Tier 分组后的分组对象（分组顺序固定 S→A→B→C→D→未分级；组内按 rank 升序，无效 rank 最后并保持源顺序）。 */
export interface CompTierGroup<T = Comp> {
  key: CompTierGroupKey;
  label: string;
  cls: string;
  comps: T[];
}

/** 统计格数据（供 StatsGrid 渲染）。 */
export interface StatTile {
  label: string;
  value: string;
  title: string;
}

const TIER_GROUPS: readonly { key: CompTierGroupKey; label: string; cls: string }[] = [
  { key: 'S', label: 'S 级', cls: 'tier-s' },
  { key: 'A', label: 'A 级', cls: 'tier-a' },
  { key: 'B', label: 'B 级', cls: 'tier-b' },
  { key: 'C', label: 'C 级', cls: 'tier-c' },
  { key: 'D', label: 'D 级', cls: 'tier-d' },
  { key: 'none', label: '未分级', cls: 'tier-none' },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/**
 * 搜索匹配（大小写不敏感）：阵容名、units / flexUnits 英雄名、traits 羁绊名、requirementBadges 徽章名。
 * query 为空/仅空白时，合法 comp 返回 true；comp 非对象返回 false。
 */
export function compMatchesQuery(comp: unknown, query: unknown): boolean {
  if (!isRecord(comp)) return false;
  const q = asText(query).trim().toLowerCase();
  if (!q) return true;
  const parts: string[] = [asText(comp.name)];
  for (const unit of asArray<unknown>(comp.units)) {
    if (isRecord(unit)) parts.push(asText(unit.name));
  }
  for (const unit of asArray<unknown>(comp.flexUnits)) {
    if (isRecord(unit)) parts.push(asText(unit.name));
  }
  for (const trait of asArray<unknown>(comp.traits)) {
    if (isRecord(trait)) parts.push(asText(trait.name));
  }
  for (const badge of asArray<unknown>(comp.requirementBadges)) {
    if (isRecord(badge)) parts.push(asText(badge.name));
  }
  return parts.join('\n').toLowerCase().includes(q);
}

/** 有效名次：有限正数；其余（<=0 / 缺失 / 非数字）返回 null，排在组内最后。 */
function positiveRank(rank: unknown): number | null {
  return typeof rank === 'number' && Number.isFinite(rank) && rank > 0 ? rank : null;
}

/** 组内 rank 升序比较：有效名次在前，无效名次在后；同为有效/无效时返回 0（交给源下标保持稳定）。 */
function compareCompRank(a: { rank?: unknown }, b: { rank?: unknown }): number {
  const ra = positiveRank(a.rank);
  const rb = positiveRank(b.rank);
  if (ra !== null && rb !== null) return ra - rb;
  if (ra !== null) return -1;
  if (rb !== null) return 1;
  return 0;
}

/**
 * 按 Tier 分组：S → A → B → C → D → 未分级（'none'）；空组不返回。
 * 组内按 rank 升序（对齐 op.gg 页面 #1,#2,#3… 排行）：有限正数优先，
 * rank<=0/缺失排在最后并保持源顺序（显式源下标 tie-break 的稳定排序）。
 * 非对象条目跳过，非数组返回 []。
 */
export function groupCompsByTier<T extends { tier?: unknown; rank?: unknown }>(
  comps: readonly (T | null | undefined)[] | null | undefined,
): CompTierGroup<T>[] {
  if (!Array.isArray(comps)) return [];
  const groups: CompTierGroup<T>[] = [];
  for (const def of TIER_GROUPS) {
    const matched: T[] = [];
    for (const comp of comps) {
      if (!comp || typeof comp !== 'object') continue;
      const key = tierKey(comp.tier) || 'none';
      if (key === def.key) matched.push(comp);
    }
    if (matched.length) {
      const sorted = matched
        .map((comp, index) => ({ comp, index }))
        .sort((a, b) => compareCompRank(a.comp, b.comp) || a.index - b.index)
        .map((entry) => entry.comp);
      groups.push({ key: def.key, label: def.label, cls: def.cls, comps: sorted });
    }
  }
  return groups;
}

/** 按 id 查找首个匹配的阵容；空 id / 非数组返回 null。 */
export function findCompById<T extends { id?: unknown }>(
  comps: readonly (T | null | undefined)[] | null | undefined,
  id: unknown,
): T | null {
  if (!id || !Array.isArray(comps)) return null;
  for (const comp of comps) {
    if (comp && typeof comp === 'object' && comp.id === id) return comp;
  }
  return null;
}

/**
 * 核心统计格列表（顺序与旧 compStatsGrid 一致）：
 * 平均名次 / 前四率 / 吃鸡率 / 选取率 / 场次，可选追加评分。
 */
export function compStatTiles(stats: unknown, opts?: { includeScore?: boolean }): StatTile[] {
  const st: Record<string, unknown> = isRecord(stats) ? stats : {};
  const tiles: StatTile[] = [
    { label: '平均名次', value: fixed(st.avgPlacement, 2), title: '平均名次（越低越好）' },
    { label: '前四率', value: pct(st.top4Rate), title: '进入前四名的概率' },
    { label: '吃鸡率', value: pct(st.winRate), title: '获得第一名的概率' },
    { label: '选取率', value: pct(st.pickRate), title: '阵容选取率' },
    { label: '场次', value: int(st.count), title: '样本对局数' },
  ];
  if (opts && opts.includeScore) {
    tiles.push({ label: '评分', value: fixed(st.score, 2), title: 'op.gg 综合评分' });
  }
  return tiles;
}
