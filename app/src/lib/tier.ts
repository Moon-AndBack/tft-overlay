/**
 * 分级 / 羁绊样式 / 角色分组的纯逻辑（从旧版 util 与 champions 页迁移）。
 */
import type { TierKey } from '../types';

/** 阵容 / 英雄分级顺序：OP → S → A → B → C → D（OP 为最高档）。 */
export const TIER_ORDER = ['OP', 'S', 'A', 'B', 'C', 'D'] as const;

/** 角色归组键（cap 归入 other，与旧 util.roleKey 一致）。 */
export type RoleGroupKey = 'carry' | 'tank' | 'other';

/** 角色分组结果（保持组内原顺序）。 */
export interface RoleGroup<T> {
  key: RoleGroupKey;
  label: string;
  units: T[];
}

const TRAIT_STYLES: Record<string, { cls: string; label: string }> = {
  bronze: { cls: 'trait-style-bronze', label: '青铜' },
  silver: { cls: 'trait-style-silver', label: '白银' },
  gold: { cls: 'trait-style-gold', label: '黄金' },
  prismatic: { cls: 'trait-style-prismatic', label: '棱彩' },
  unique: { cls: 'trait-style-unique', label: '独特' },
};

function rawKey(value: unknown): string {
  return (value === null || value === undefined ? '' : String(value)).trim();
}

/** 大小写/空白容错的 Tier 键；未知或空返回 ''。 */
export function tierKey(tier: unknown): TierKey | '' {
  const t = rawKey(tier).toUpperCase();
  return TIER_ORDER.find((key) => key === t) ?? '';
}

/** Tier 文本：未知返回 '—'。 */
export function tierLabel(tier: unknown): string {
  return tierKey(tier) || '—';
}

/** Tier CSS 类：'tier-op' / 'tier-s'..'tier-d'，未知/空返回 'tier-none'。 */
export function tierClass(tier: unknown): string {
  const key = tierKey(tier);
  return key ? `tier-${key.toLowerCase()}` : 'tier-none';
}

/** Tier 排序权重：OP=0、S=1..D=5，未知/未分级=99。 */
export function tierRank(tier: unknown): number {
  const key = tierKey(tier);
  return key ? TIER_ORDER.indexOf(key) : 99;
}

/** 羁绊样式 CSS 类；未知/空返回 'trait-style-none'。 */
export function traitStyleClass(style: unknown): string {
  const key = rawKey(style).toLowerCase();
  return TRAIT_STYLES[key]?.cls ?? 'trait-style-none';
}

/** 羁绊样式中文标签；未知/空返回 ''。 */
export function traitStyleLabel(style: unknown): string {
  const key = rawKey(style).toLowerCase();
  return TRAIT_STYLES[key]?.label ?? '';
}

/** 把源 role 归一为 'carry' | 'tank' | 'other'（cap 归入 other）。 */
export function roleKey(role: unknown): RoleGroupKey {
  const r = rawKey(role).toLowerCase();
  if (r === 'carry') return 'carry';
  if (r === 'tank') return 'tank';
  return 'other';
}

/** roleKey 的别名（任务命名）。 */
export function roleGroup(role: unknown): RoleGroupKey {
  return roleKey(role);
}

/**
 * 按 carry / tank / other 分组，保持组内原顺序；空组不返回。
 * 非数组返回 []，非对象条目忽略。
 */
export function groupUnitsByRole<T extends { role?: unknown }>(
  units: readonly (T | null | undefined)[] | null | undefined,
): RoleGroup<T>[] {
  const buckets: Record<RoleGroupKey, T[]> = { carry: [], tank: [], other: [] };
  if (!Array.isArray(units)) return [];
  for (const unit of units) {
    if (unit && typeof unit === 'object') buckets[roleKey(unit.role)].push(unit);
  }
  const groups: RoleGroup<T>[] = [
    { key: 'carry', label: '核心输出', units: buckets.carry },
    { key: 'tank', label: '前排坦克', units: buckets.tank },
    { key: 'other', label: '功能位 / 其他', units: buckets.other },
  ];
  return groups.filter((g) => g.units.length > 0);
}
