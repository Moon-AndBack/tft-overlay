/**
 * 费用档 / 费用色纯逻辑（与旧版 components 的 normalizeCost / costTierOf / costClassFor 对齐）。
 */
import { asNumber, asText } from './format';

/** 按 key 查找英雄缓存的回调（用于 cost 缺失时回退）。 */
export type CostLookup = (key: string) => unknown;

/**
 * 归一化费用档：1–5 原值（先四舍五入）；≥7 → 7（棱彩）；其余（0 / 负数 / 6 / 未知）→ 0。
 */
export function normalizeCost(value: unknown): number {
  const n = Math.round(asNumber(value, 0));
  if (!Number.isFinite(n) || n < 1) return 0;
  if (n >= 7) return 7;
  return n <= 5 ? n : 0;
}

/** 费用档优先级：先 sourceCost，无效/为 0 时回退 fallbackCost。 */
export function resolveCostTier(sourceCost: unknown, fallbackCost?: unknown): number {
  const first = normalizeCost(sourceCost);
  return first || normalizeCost(fallbackCost);
}

/**
 * 费用档：原始数字/字符串直接归一化；对象优先 unit.cost，
 * 缺失/为 0 时用 key || championKey 经 lookup 回退（无 lookup 则为 0）。
 */
export function costTierOf(unit: unknown, lookup?: CostLookup): number {
  if (typeof unit === 'number' || typeof unit === 'string') return normalizeCost(unit);
  const u: { cost?: unknown; key?: unknown; championKey?: unknown } =
    unit !== null && typeof unit === 'object' ? (unit as { cost?: unknown; key?: unknown; championKey?: unknown }) : {};
  const n = normalizeCost(u.cost);
  if (n) return n;
  if (typeof lookup !== 'function') return 0;
  const key = asText(u.key) || asText(u.championKey);
  if (!key) return 0;
  let ref: unknown = null;
  try {
    ref = lookup(key);
  } catch {
    ref = null;
  }
  const refCost = ref !== null && typeof ref === 'object' ? (ref as { cost?: unknown }).cost : undefined;
  return normalizeCost(refCost);
}

/** 费用 CSS 类：'cost-1'..'cost-5' / 'cost-7'；无费用返回 ''。 */
export function costClassFor(unit: unknown, lookup?: CostLookup): string {
  const n = costTierOf(unit, lookup);
  return n ? `cost-${n}` : '';
}
