/**
 * 英雄 → 适配阵容本地反查（与旧版 champions 页的
 * compareFit / findCompsForChampion 行为对齐）。
 */
import type { Comp, Unit } from '../types';
import { asArray, asNumber, asText } from './format';
import { tierRank } from './tier';

/** 单条命中：unit 为命中的主力或灵活位单位，isFlex 标记是否来自 flexUnits。 */
export interface FitHit {
  unit: Unit;
  isFlex: boolean;
}

/** 一条适配阵容：comp 与按“主力在前、灵活位在后”收集的命中列表。 */
export interface FitCompEntry {
  comp: Comp;
  hits: FitHit[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function readStat(comp: Record<string, unknown> | null, field: string): unknown {
  if (!comp) return undefined;
  const stats = comp.stats;
  return isRecord(stats) ? stats[field] : undefined;
}

function compRankNum(comp: Record<string, unknown>): number {
  const raw = comp.rank;
  if (raw === null || raw === undefined || raw === '') return 9999;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 9999;
}

/**
 * 适配阵容排序比较器：
 * Tier（S→D→未分级）升序 → rank 升序（缺失/非法按 9999）→ stats.score 降序 → stats.count 降序。
 */
export function compareFit(a: unknown, b: unknown): number {
  const ca = isRecord(a) && isRecord(a.comp) ? a.comp : null;
  const cb = isRecord(b) && isRecord(b.comp) ? b.comp : null;
  const ta = tierRank(ca ? ca.tier : undefined);
  const tb = tierRank(cb ? cb.tier : undefined);
  if (ta !== tb) return ta - tb;
  const ra = ca ? compRankNum(ca) : 9999;
  const rb = cb ? compRankNum(cb) : 9999;
  if (ra !== rb) return ra - rb;
  const sa = asNumber(readStat(ca, 'score'), 0);
  const sb = asNumber(readStat(cb, 'score'), 0);
  if (sb !== sa) return sb - sa;
  return asNumber(readStat(cb, 'count'), 0) - asNumber(readStat(ca, 'count'), 0);
}

function pushHits(target: FitHit[], rawUnits: unknown, key: string, isFlex: boolean): void {
  for (const raw of asArray<unknown>(rawUnits)) {
    if (raw && typeof raw === 'object' && (raw as { key?: unknown }).key === key) {
      target.push({ unit: raw as Unit, isFlex });
    }
  }
}

/**
 * 本地反查：找出 units（含 flexUnits）里包含 championKey 的阵容，附带命中单位列表。
 * - championKey 经 asText 后为空 → []；
 * - 每个阵容的 hits 顺序：主力 units 命中（按原顺序）在前，灵活位 flexUnits 命中在后；
 * - 结果按 compareFit 排序，不修改入参数组；同 key 重复单位均保留。
 */
export function fitCompsForChampion(
  comps: readonly unknown[] | null | undefined,
  championKey: unknown,
): FitCompEntry[] {
  const key = asText(championKey);
  const out: FitCompEntry[] = [];
  if (!key || !Array.isArray(comps)) return out;
  for (const rawComp of comps) {
    if (!rawComp || typeof rawComp !== 'object') continue;
    const comp = rawComp as Comp;
    const hits: FitHit[] = [];
    pushHits(hits, comp.units, key, false);
    pushHits(hits, comp.flexUnits, key, true);
    if (hits.length) out.push({ comp, hits });
  }
  out.sort(compareFit);
  return out;
}
