/**
 * 强化符文页纯逻辑（对齐旧版 augments 页的 normalizeOpTier / rarityKey /
 * rarityLabel / filterAugments / groupAugments 口径）。
 * 仅依赖标准 JS 与共享格式化工具，不依赖 React/DOM。
 */
import { asText } from '../../lib/format';
import { rarityLabel as sharedRarityLabel } from '../../lib/labels';
import type { Augment } from '../../types';

/** 评级分组键：OP/S/A/B/C + 其他（OTHER）。 */
export type AugTierKey = 'OP' | 'S' | 'A' | 'B' | 'C' | 'OTHER';

/** 稀有度归一化键。 */
export type AugRarityKey = 'gold' | 'silver' | 'prismatic' | 'unknown';

export interface AugTierDef {
  key: AugTierKey;
  label: string;
  title: string;
}

/** 评级分组顺序（固定 OP → S → A → B → C → 其他）。 */
export const AUG_TIERS: readonly AugTierDef[] = [
  { key: 'OP', label: 'OP', title: 'OP 级符文' },
  { key: 'S', label: 'S', title: 'S 级符文' },
  { key: 'A', label: 'A', title: 'A 级符文' },
  { key: 'B', label: 'B', title: 'B 级符文' },
  { key: 'C', label: 'C', title: 'C 级符文' },
  { key: 'OTHER', label: '其他', title: '其他评级' },
];

export interface AugmentFilterOption {
  value: string;
  label: string;
}

export const TIER_FILTER_OPTIONS: readonly AugmentFilterOption[] = [
  { value: 'all', label: '全部评级' },
  { value: 'OP', label: 'OP' },
  { value: 'S', label: 'S' },
  { value: 'A', label: 'A' },
  { value: 'B', label: 'B' },
  { value: 'C', label: 'C' },
  { value: 'OTHER', label: '其他' },
];

export const RARITY_FILTER_OPTIONS: readonly AugmentFilterOption[] = [
  { value: 'all', label: '全部稀有度' },
  { value: 'gold', label: '黄金（金）' },
  { value: 'silver', label: '白银（银）' },
  { value: 'prismatic', label: '棱彩' },
];

export const RARITY_LABELS: Readonly<Record<AugRarityKey, string>> = {
  gold: '黄金',
  silver: '白银',
  prismatic: '棱彩',
  unknown: '稀有度未知',
};

export type AugTierFilterValue = 'all' | AugTierKey;
export type AugRarityFilterValue = 'all' | Exclude<AugRarityKey, 'unknown'>;

export interface AugmentFilters {
  opTier: AugTierFilterValue;
  rarity: AugRarityFilterValue;
}

export const DEFAULT_AUGMENT_FILTERS: AugmentFilters = { opTier: 'all', rarity: 'all' };

/** 过滤条件（宽松 unknown 入参，对齐旧 filterAugments 的容错口径）。 */
export interface AugmentFilterOptions {
  query?: unknown;
  /** 'OTHER' 匹配非 OP/S/A/B/C 项；'all'/空 不过滤。 */
  opTier?: unknown;
  rarity?: unknown;
}

export interface AugmentGroup {
  key: AugTierKey;
  label: string;
  title: string;
  items: Augment[];
}

/**
 * 旧口径的对象守卫：只要求非 null 对象（数组也算对象），字段缺失/类型不对由
 * asText / normalizeOpTier / rarityKey 等后续容错处理。
 */
function isAugmentRecord(value: unknown): value is Augment {
  return typeof value === 'object' && value !== null;
}

function asList(list: unknown): unknown[] {
  return Array.isArray(list) ? list : [];
}

/** 评级归一化：OP/S/A/B/C（大小写、空白不敏感），其余（含缺失）归为 OTHER。 */
export function normalizeOpTier(tier: unknown): AugTierKey {
  const key = String(tier === null || tier === undefined ? '' : tier)
    .trim()
    .toUpperCase();
  return key === 'OP' || key === 'S' || key === 'A' || key === 'B' || key === 'C' ? key : 'OTHER';
}

/** 稀有度归一化：gold/silver/prismatic，其余归为 unknown。 */
export function rarityKey(rarity: unknown): AugRarityKey {
  const key = String(rarity === null || rarity === undefined ? '' : rarity)
    .trim()
    .toLowerCase();
  if (key === 'gold' || key === 'silver' || key === 'prismatic') return key;
  return 'unknown';
}

/** 稀有度中文标签：已知识别为 黄金/白银/棱彩（统一来自 lib/labels.ts）；未知回退原始文本，空则“稀有度未知”。 */
export function rarityLabel(rarity: unknown): string {
  return sharedRarityLabel(rarity) || RARITY_LABELS.unknown;
}

/** 评级展示文案：OTHER → 其他，其余原样。 */
export function tierLabelText(tier: unknown): string {
  const key = normalizeOpTier(tier);
  return key === 'OTHER' ? '其他' : key;
}

/** 评级样式后缀：op/s/a/b/c/other（用于 aug-tier-* / aug-edge-* / aug-group-* 类名）。 */
export function tierClassName(tier: unknown): string {
  const key = normalizeOpTier(tier);
  return key === 'OTHER' ? 'other' : key.toLowerCase();
}

/** 评级下拉值收窄：仅接受合法选项，非法回退 'all'。 */
export function toTierFilterValue(value: unknown): AugTierFilterValue {
  if (
    value === 'all' ||
    value === 'OP' ||
    value === 'S' ||
    value === 'A' ||
    value === 'B' ||
    value === 'C' ||
    value === 'OTHER'
  ) {
    return value;
  }
  return 'all';
}

/** 稀有度下拉值收窄：仅接受 all/gold/silver/prismatic，非法回退 'all'。 */
export function toRarityFilterValue(value: unknown): AugRarityFilterValue {
  if (value === 'all' || value === 'gold' || value === 'silver' || value === 'prismatic') {
    return value;
  }
  return 'all';
}

/** 搜索匹配：名称/描述（原始文本）拼接后大小写不敏感包含。 */
function matchesQuery(aug: Augment, qLower: string): boolean {
  const hay = [asText(aug.name), asText(aug.description)].join('\n').toLowerCase();
  return hay.indexOf(qLower) >= 0;
}

/**
 * 按搜索（名称/描述）、opTier、rarity 过滤；非对象项忽略，输出保持源顺序。
 * opTier 传 'OTHER' 匹配非 OP/S/A/B/C 项；rarity 匹配 gold/silver/prismatic（大小写不敏感）。
 */
export function filterAugments(list: unknown, opts?: AugmentFilterOptions | null): Augment[] {
  const o: AugmentFilterOptions = opts && typeof opts === 'object' ? opts : {};
  const q = asText(o.query).trim().toLowerCase();
  const opTier = o.opTier && o.opTier !== 'all' ? normalizeOpTier(o.opTier) : '';
  const rarity = o.rarity && o.rarity !== 'all' ? String(o.rarity).trim().toLowerCase() : '';
  const result: Augment[] = [];
  for (const item of asList(list)) {
    if (!isAugmentRecord(item)) continue;
    if (opTier && normalizeOpTier(item.opTier) !== opTier) continue;
    if (rarity && rarityKey(item.rarity) !== rarity) continue;
    if (q && !matchesQuery(item, q)) continue;
    result.push(item);
  }
  return result;
}

/** 按 OP / S / A / B / C / 其他 分组；空组省略，组内保持源顺序。 */
export function groupAugments(list: unknown): AugmentGroup[] {
  const buckets: Record<AugTierKey, Augment[]> = {
    OP: [],
    S: [],
    A: [],
    B: [],
    C: [],
    OTHER: [],
  };
  for (const item of asList(list)) {
    if (!isAugmentRecord(item)) continue;
    buckets[normalizeOpTier(item.opTier)].push(item);
  }
  return AUG_TIERS.map((tier) => ({
    key: tier.key,
    label: tier.label,
    title: tier.title,
    items: buckets[tier.key],
  })).filter((group) => group.items.length > 0);
}
