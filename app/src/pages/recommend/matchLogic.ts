/**
 * 搭配推荐页 C 子标签（按已有英雄匹配阵容）纯逻辑
 * （对齐旧版 recommend 页的 unitWeight / buildRoster / matchComps / topMatchComps）。
 */
import type { Comp, Unit } from '../../types';
import { asArray, asNumber, asText } from '../../lib/format';
import { COST_FIVE_PLUS, normalizeCostToken } from '../../lib/championSearch';
import { tierRank } from '../../lib/tier';

/** 默认展示 Top N。 */
export const MATCH_TOP_N = 10;

/** 单位权重：核心主力=2、其他主力=1、灵活位=0.5。 */
export const WEIGHT_CORE = 2;
export const WEIGHT_MAIN = 1;
export const WEIGHT_FLEX = 0.5;

/** roster 条目（去重后的阵容单位）。 */
export interface RosterUnit {
  key: string;
  unit: Unit;
  isFlex: boolean;
  weight: number;
  hit: boolean;
  core: boolean;
}

/** 单个阵容的匹配结果。 */
export interface MatchResult {
  comp: Comp;
  ratio: number;
  matchedWeight: number;
  totalWeight: number;
  coreMatched: number;
  coreTotal: number;
  roster: RosterUnit[];
}

function asObjectRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function compRankNum(comp: unknown): number {
  const raw = asObjectRecord(comp)?.rank;
  if (raw === null || raw === undefined || raw === '') return 9999;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 9999;
}

function compScore(comp: unknown): number {
  const stats = asObjectRecord(asObjectRecord(comp)?.stats);
  return asNumber(stats?.score, 0);
}

/** 单位权重：灵活位 0.5；主力核心 2；其他主力 1。 */
export function unitWeight(unit: unknown, isFlex: boolean): number {
  if (isFlex) return WEIGHT_FLEX;
  const core = unit !== null && typeof unit === 'object' && !!(unit as { isCore?: unknown }).isCore;
  return core ? WEIGHT_CORE : WEIGHT_MAIN;
}

/**
 * 构建阵容 roster：主力 units 在前、灵活位 flexUnits 在后；
 * 按 key（缺失时回退 name）去重，首次出现优先；same key 不会重复计权重。
 */
export function buildRoster(comp: unknown, selectedSet: ReadonlySet<string>): RosterUnit[] {
  const roster: RosterUnit[] = [];
  const seen = new Set<string>();
  const cObj = asObjectRecord(comp);
  if (!cObj) return roster;
  const add = (rawUnits: unknown, isFlex: boolean): void => {
    for (const raw of asArray<unknown>(rawUnits)) {
      if (raw === null || typeof raw !== 'object') continue;
      const unit = raw as Unit;
      const key = asText(unit.key) || asText(unit.name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const weight = unitWeight(unit, isFlex);
      const hit = selectedSet.has(key);
      const core = !isFlex && !!unit.isCore;
      roster.push({ key, unit, isFlex, weight, hit, core });
    }
  };
  add(cObj.units, false);
  add(cObj.flexUnits, true);
  return roster;
}

/**
 * 计算已选英雄与各阵容的匹配度（0..1），仅保留至少命中 1 个单位的阵容；
 * 排序：匹配度降序 → 命中权重降序 → Tier（S→D→未分级）→ rank 升序 → score 降序。
 */
export function matchComps(compList: unknown, selectedKeys: unknown): MatchResult[] {
  const sel = new Set<string>();
  for (const raw of asArray<unknown>(selectedKeys)) {
    const key = asText(raw);
    if (key) sel.add(key);
  }
  if (!sel.size) return [];
  const out: MatchResult[] = [];
  for (const rawComp of asArray<unknown>(compList)) {
    if (rawComp === null || typeof rawComp !== 'object') continue;
    const comp = rawComp as Comp;
    const roster = buildRoster(comp, sel);
    if (!roster.length) continue;
    let total = 0;
    let matched = 0;
    let coreTotal = 0;
    let coreMatched = 0;
    for (const r of roster) {
      total += r.weight;
      if (r.hit) matched += r.weight;
      if (r.core) {
        coreTotal += 1;
        if (r.hit) coreMatched += 1;
      }
    }
    if (matched <= 0) continue;
    out.push({
      comp,
      ratio: total > 0 ? matched / total : 0,
      matchedWeight: matched,
      totalWeight: total,
      coreMatched,
      coreTotal,
      roster,
    });
  }
  out.sort((a, b) => {
    if (b.ratio !== a.ratio) return b.ratio - a.ratio;
    if (b.matchedWeight !== a.matchedWeight) return b.matchedWeight - a.matchedWeight;
    const ta = tierRank(a.comp.tier);
    const tb = tierRank(b.comp.tier);
    if (ta !== tb) return ta - tb;
    const ra = compRankNum(a.comp);
    const rb = compRankNum(b.comp);
    if (ra !== rb) return ra - rb;
    return compScore(b.comp) - compScore(a.comp);
  });
  return out;
}

/** 匹配结果取前 limit（默认 10）条。 */
export function topMatchComps(compList: unknown, selectedKeys: unknown, limit: number = MATCH_TOP_N): MatchResult[] {
  const n = typeof limit === 'number' && limit > 0 ? limit : MATCH_TOP_N;
  return matchComps(compList, selectedKeys).slice(0, n);
}

/** 费用筛选最大值：1–5 费 chips（基础费用上限）。 */
export const COST_FILTER_MAX = 5;

/**
 * 「5费+」在费用集合中的内部哨兵值（= COST_FILTER_MAX + 1）：
 * 语义是 cost > 5（6 费及以上，不含 5 费，7 费棱彩同样命中），不是 6 费精确匹配。
 * 费用集合保持 number[]（页面状态不感知 '5+' 字符串），UI chip 通过 '5+' token 切换。
 */
export const COST_FILTER_PLUS = COST_FILTER_MAX + 1;

/** 解析单个费用 token：'5+'（别名 5plus/5p）与内部哨兵 → COST_FILTER_PLUS；1–5 取整；其余 null。 */
function parseCostToken(raw: unknown): number | null {
  if (raw === COST_FILTER_PLUS) return COST_FILTER_PLUS;
  const token = normalizeCostToken(raw);
  if (token === COST_FIVE_PLUS) return COST_FILTER_PLUS;
  if (token === null || token > COST_FILTER_MAX) return null;
  return token;
}

/** 费用是否命中筛选集合：集合内精确匹配；选中「5费+」时 cost > 5 也命中（不含 5 费）。 */
function matchesCostFilter(cost: number, selected: ReadonlySet<number>): boolean {
  if (selected.has(cost)) return true;
  return selected.has(COST_FILTER_PLUS) && cost > COST_FILTER_MAX;
}

/** 归一化费用筛选：去非法/越界值、去重、升序（1..5 后接「5费+」哨兵）；非数组/空值返回 []。 */
export function normalizeCostFilter(costs: unknown): number[] {
  const out: number[] = [];
  for (const raw of asArray<unknown>(costs)) {
    const n = parseCostToken(raw);
    if (n === null) continue;
    if (!out.includes(n)) out.push(n);
  }
  out.sort((a, b) => a - b);
  return out;
}

/** 切换费用筛选：'all' 清空；合法费用（1–5 / '5+'）已选则移除、未选则追加（保持升序）；非法 token 不变。 */
export function toggleCostFilter(costs: readonly unknown[], raw: unknown): number[] {
  if (raw === 'all') return [];
  const n = parseCostToken(raw);
  const current = normalizeCostFilter(costs);
  if (n === null) return current;
  const next = current.includes(n) ? current.filter((value) => value !== n) : [...current, n];
  next.sort((a, b) => a - b);
  return next;
}

/**
 * 按费用集合过滤英雄列表：空集合（不过滤）原样返回全部；
 * 否则只保留命中集合的英雄（1–5 取整精确匹配；选中「5费+」时 6 费及以上命中，不含 5 费；
 * 未知/越界费用不命中）。
 */
export function filterChampionsByCost<T>(list: readonly T[] | null | undefined, costs: unknown): T[] {
  const source = asArray<T>(list);
  const selected = normalizeCostFilter(costs);
  if (!selected.length) return source;
  const set = new Set(selected);
  return source.filter((champ) => {
    if (champ === null || typeof champ !== 'object') return false;
    return matchesCostFilter(Math.round(asNumber((champ as { cost?: unknown }).cost, 0)), set);
  });
}

/**
 * 已选英雄中不在当前费用筛选可见范围内的数量（用于提示“已选保留、仍参与匹配”）：
 * 无筛选时 0；champs 中找不到的 key（缓存回退等）不计；重复 key 只算一次；
 * 选中「5费+」时 6 费及以上视为可见（5 费仍隐藏）。
 */
export function countHiddenSelected(champs: unknown, selectedKeys: unknown, costs: unknown): number {
  const selected = normalizeCostFilter(costs);
  if (!selected.length) return 0;
  const set = new Set(selected);
  const costByKey = new Map<string, number>();
  for (const raw of asArray<unknown>(champs)) {
    if (raw === null || typeof raw !== 'object') continue;
    const champ = raw as { key?: unknown; cost?: unknown };
    const key = asText(champ.key);
    if (key && !costByKey.has(key)) costByKey.set(key, Math.round(asNumber(champ.cost, 0)));
  }
  let hidden = 0;
  const seen = new Set<string>();
  for (const raw of asArray<unknown>(selectedKeys)) {
    const key = asText(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const cost = costByKey.get(key);
    if (cost !== undefined && !matchesCostFilter(cost, set)) hidden += 1;
  }
  return hidden;
}

/** 权重文案：整数原样、非整数保留 1 位小数（2 → '2'、0.5 → '0.5'、1.25 → '1.3'）。 */
export function weightText(value: unknown): string {
  const n = asNumber(value, 0);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/** roster 命中数量。 */
export function rosterHitCount(roster: readonly RosterUnit[]): number {
  let count = 0;
  for (const r of roster) if (r.hit) count += 1;
  return count;
}
