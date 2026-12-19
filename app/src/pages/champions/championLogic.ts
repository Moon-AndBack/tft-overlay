/**
 * 英雄页纯逻辑：费用筛选 chips、列表筛选/默认排序编排、角色/费用文案、技能与基础属性探测。
 * 与旧版 champions 页对齐（只做纯计算，无 React/DOM 依赖）。
 */
import type { CacheInfo, Champion, ChampionStats, StatusMeta } from '../../types';
import { asArray, asNumber, asText } from '../../lib/format';
export { roleText } from '../../lib/format';
import {
  COST_FIVE_PLUS,
  costTokenSortValue,
  filterChampions,
  filterHeroesByNameTraits,
  normalizeCostToken,
  sortChampionsByPlacement,
} from '../../lib/championSearch';
import { sanitizeGameText } from '../../lib/gameText';

/** 费用筛选 token：1–5 或 '5+'（匹配 cost > 5）。 */
export type CostToken = number | '5+';

export interface CostFilterOption {
  value: CostToken;
  label: string;
  cls: string;
}

/** 费用 chips 顺序：1、2、3、4、5 费、五费+（「全部」由组件单独渲染在最前）。 */
export const COST_FILTER_OPTIONS: readonly CostFilterOption[] = [
  { value: 1, label: '1 费', cls: 'cost-1' },
  { value: 2, label: '2 费', cls: 'cost-2' },
  { value: 3, label: '3 费', cls: 'cost-3' },
  { value: 4, label: '4 费', cls: 'cost-4' },
  { value: 5, label: '5 费', cls: 'cost-5' },
  { value: COST_FIVE_PLUS, label: '五费+', cls: 'cost-plus' },
];

/** 对象守卫（数组也按对象处理，与旧 typeof === 'object' 容错口径一致）。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

export function isChampionShape(value: unknown): value is Champion {
  return value !== null && typeof value === 'object';
}

export function isStatsShape(value: unknown): value is ChampionStats {
  return value !== null && typeof value === 'object';
}

/** 将 unknown 收窄为 Champion 外形；非对象返回零值英雄外形（组件内部均按未知字段容错读取）。 */
export function asChampionLike(value: unknown): Champion {
  if (isChampionShape(value)) return value;
  return {
    key: '',
    name: '',
    cost: 0,
    imageUrl: '',
    traits: [],
    stats: { totalCount: 0, winCount: 0, top4Count: 0, avgPlacement: 0, winRate: 0, top4Rate: 0 },
    ability: { name: '', description: '', imageUrl: '' },
    role: '',
    unlock: [],
  };
}

/** 归一化费用列表：去非法值、去重、按 1..5 → 五费+ 排序。 */
export function normalizeCostList(costs: unknown): CostToken[] {
  const list: CostToken[] = [];
  for (const raw of asArray<unknown>(costs)) {
    const token = normalizeCostToken(raw);
    if (token === null) continue;
    if (!list.includes(token)) list.push(token);
  }
  list.sort((a, b) => costTokenSortValue(a) - costTokenSortValue(b));
  return list;
}

/**
 * 切换费用筛选（对齐旧 toggle-cost）：
 * rawToken === 'all' → 清空；其余归一化为合法 token，已选则移除、未选则追加，并保持排序。
 */
export function toggleCostFilter(costs: readonly unknown[], rawToken: unknown): CostToken[] {
  if (rawToken === 'all') return [];
  const token = normalizeCostToken(rawToken);
  const current = normalizeCostList(costs);
  if (token === null) return current;
  const next = current.includes(token)
    ? current.filter((value) => value !== token)
    : [...current, token];
  next.sort((a, b) => costTokenSortValue(a) - costTokenSortValue(b));
  return next;
}

export interface ChampionSearchLike {
  name?: unknown;
  traits?: unknown;
  cost?: unknown;
  stats?: unknown;
}

/**
 * 列表可见英雄：先按名称/羁绊搜索（filterHeroesByNameTraits），再按费用多选过滤
 * （filterChampions：1–5 精确、'5+' 匹配 cost > 5、多选取并集），最后按默认平均名次排行。
 */
export function selectVisibleChampions<T extends ChampionSearchLike>(
  list: readonly (T | null | undefined)[] | null | undefined,
  query: unknown,
  costs: unknown,
): T[] {
  const byQuery = filterHeroesByNameTraits<T>(list, query);
  const byCost = filterChampions<T>(byQuery, { costs });
  return sortChampionsByPlacement<T>(byCost);
}

/** 费用标签文案：有效费用 → 'N 费'，否则 '费用未知'。 */
export function costLabelOf(cost: unknown): string {
  const n = Math.round(asNumber(cost, 0));
  return n > 0 ? `${n} 费` : '费用未知';
}

export interface AbilityView {
  name: string;
  description: string;
  imageUrl: string;
}

/** 技能展示模型：描述先过 sanitizeGameText（清洗 %i:...% 占位符）再展示。 */
export function abilityViewOf(champion: unknown): AbilityView {
  const champ = isRecord(champion) ? champion : {};
  const ability = isRecord(champ.ability) ? champ.ability : {};
  return {
    name: asText(ability.name),
    description: sanitizeGameText(asText(ability.description)),
    imageUrl: asText(ability.imageUrl),
  };
}

export interface BaseStatField {
  keys: readonly string[];
  label: string;
}

export const BASE_STAT_FIELDS: readonly BaseStatField[] = [
  { keys: ['hp', 'health', 'baseHp', 'maxHp'], label: '生命值' },
  { keys: ['damage', 'ad', 'attackDamage', 'baseAd'], label: '攻击力' },
  { keys: ['armor', 'baseArmor'], label: '护甲' },
  { keys: ['magicResist', 'mr', 'spellResist', 'baseMr'], label: '魔抗' },
  { keys: ['attackSpeed', 'as', 'baseAs'], label: '攻速' },
  { keys: ['range', 'attackRange', 'baseRange'], label: '攻击距离' },
  { keys: ['mana', 'baseMana', 'maxMana'], label: '法力值' },
  { keys: ['startingMana', 'startMana'], label: '初始法力' },
  { keys: ['critChance', 'crit'], label: '暴击率' },
];

const STAT_PICK_KEYS = ['base', 'value', 'flat', 'total', 'initial'] as const;

/** 基础属性原始值 → 展示文本（数字取整或保留 2 位；对象按 base/value/flat/total/initial 探测）。 */
export function resolveStatValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return '';
    return Number.isInteger(raw) ? String(raw) : String(Math.round(raw * 100) / 100);
  }
  if (typeof raw === 'string') return raw.trim();
  if (isRecord(raw)) {
    for (const key of STAT_PICK_KEYS) {
      const value = resolveStatValue(raw[key]);
      if (value !== '') return value;
    }
  }
  return '';
}

export interface BaseStatEntry {
  label: string;
  value: string;
}

/**
 * 基础属性（契约未强制字段，按多来源依次探测，缺省字段跳过）：
 * 来源顺序 detail.baseStats → detail.attributes → champ.baseStats → champ.attributes → champ.stats → detail.stats。
 */
export function baseStatsEntries(champion: unknown, detail: unknown): BaseStatEntry[] {
  const champ = isRecord(champion) ? champion : null;
  const det = isRecord(detail) ? detail : null;
  const candidates: unknown[] = [
    det ? det.baseStats : undefined,
    det ? det.attributes : undefined,
    champ ? champ.baseStats : undefined,
    champ ? champ.attributes : undefined,
    champ ? champ.stats : undefined,
    det ? det.stats : undefined,
  ];
  const sources: Record<string, unknown>[] = [];
  for (const source of candidates) {
    if (isRecord(source)) sources.push(source);
  }
  const out: BaseStatEntry[] = [];
  for (const field of BASE_STAT_FIELDS) {
    let value = '';
    for (const source of sources) {
      for (const key of field.keys) {
        const resolved = resolveStatValue(source[key]);
        if (resolved !== '') {
          value = resolved;
          break;
        }
      }
      if (value !== '') break;
    }
    if (value !== '') out.push({ label: field.label, value });
  }
  return out;
}

function optionalText(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** 未知 meta → 状态栏可消费的 StatusMeta（仅保留已知字段）。 */
export function toStatusMeta(value: unknown): StatusMeta | null {
  if (!isRecord(value)) return null;
  return {
    patch: optionalText(value.patch),
    version: optionalText(value.version),
    region: optionalText(value.region),
    updatedAt: optionalText(value.updatedAt),
  };
}

/** 未知 cache → 安全 CacheInfo（非对象返回 null）。 */
export function toCacheInfo(value: unknown): CacheInfo | null {
  if (!isRecord(value)) return null;
  return {
    fromCache: !!value.fromCache,
    cachedAt: optionalText(value.cachedAt),
  };
}
