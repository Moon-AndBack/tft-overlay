/**
 * 英雄列表搜索 / 默认名次排序 / 费用筛选（与旧版 champions 页对齐）。
 */
import { asArray, asNumber, asText } from './format';

/** 五费+ 筛选 token（匹配 cost > 5，即 6 费及以上，不含 5 费）。 */
export const COST_FIVE_PLUS = '5+';

/** 费用筛选选项。 */
export interface ChampionFilterOptions {
  query?: unknown;
  costs?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function championHaystack(champ: { name?: unknown; traits?: unknown }): string {
  const names: string[] = [asText(champ.name)];
  for (const trait of asArray<unknown>(champ.traits)) {
    if (isRecord(trait)) names.push(asText(trait.name));
  }
  return names.filter(Boolean).join('\n').toLowerCase();
}

/** 列表搜索：按英雄名称 / 羁绊名称匹配（大小写不敏感、query 两端 trim）；空 query 返回全部对象条目。 */
export function filterHeroesByNameTraits<T extends { name?: unknown; traits?: unknown }>(
  list: readonly (T | null | undefined)[] | null | undefined,
  query: unknown,
): T[] {
  if (!Array.isArray(list)) return [];
  const q = asText(query).trim().toLowerCase();
  const out: T[] = [];
  for (const champ of list) {
    if (!champ || typeof champ !== 'object') continue;
    if (q && !championHaystack(champ).includes(q)) continue;
    out.push(champ);
  }
  return out;
}

/** 名次有效值：样本数 > 0 且 avgPlacement > 0 才有效，否则返回 Infinity（排最后）。 */
export function rankPlacement(avgPlacement: unknown, sampleCount: unknown): number {
  const avg = asNumber(avgPlacement, 0);
  const n = asNumber(sampleCount, 0);
  if (!(n > 0) || !(avg > 0) || !Number.isFinite(avg)) return Number.POSITIVE_INFINITY;
  return avg;
}

/**
 * 英雄列表默认排行：stats.avgPlacement 升序；
 * totalCount<=0 或 avgPlacement 缺失/<=0 排最后；并列 totalCount 降序；再并列保持源顺序。
 * 非对象条目被过滤，不修改入参数组。
 */
export function sortChampionsByPlacement<T extends { stats?: unknown }>(
  list: readonly (T | null | undefined)[] | null | undefined,
): T[] {
  if (!Array.isArray(list)) return [];
  const rows: { champ: T; index: number }[] = [];
  list.forEach((champ, index) => {
    if (champ && typeof champ === 'object') rows.push({ champ, index });
  });
  rows.sort((a, b) => {
    const sa: Record<string, unknown> = isRecord(a.champ.stats) ? a.champ.stats : {};
    const sb: Record<string, unknown> = isRecord(b.champ.stats) ? b.champ.stats : {};
    const pa = rankPlacement(sa.avgPlacement, sa.totalCount);
    const pb = rankPlacement(sb.avgPlacement, sb.totalCount);
    if (pa !== pb) return pa < pb ? -1 : 1;
    const ca = asNumber(sa.totalCount, 0);
    const cb = asNumber(sb.totalCount, 0);
    if (cb !== ca) return cb - ca;
    return a.index - b.index;
  });
  return rows.map((row) => row.champ);
}

/** 费用筛选 token 归一化：'5+'（别名 5plus / 5p）→ '5+'；正数 → 四舍五入整数；其余 → null。 */
export function normalizeCostToken(value: unknown): number | '5+' | null {
  if (typeof value === 'string') {
    const t = value.trim().toLowerCase();
    if (t === '5+' || t === '5plus' || t === '5p') return COST_FIVE_PLUS;
  }
  const n = Math.round(asNumber(value, 0));
  return n > 0 ? n : null;
}

/**
 * 费用是否命中已选费用：1–5 费精确匹配；'5+' 匹配 cost > 5（6 费及以上，不含 5 费）；
 * 多选取并集；costs 为空返回 true。
 */
export function costMatchesFilters(cost: unknown, costs: unknown): boolean {
  const list = asArray<unknown>(costs);
  if (!list.length) return true;
  const n = Math.round(asNumber(cost, 0));
  for (const raw of list) {
    const token = normalizeCostToken(raw);
    if (token === COST_FIVE_PLUS) {
      if (n > 5) return true;
    } else if (token !== null && n === token) {
      return true;
    }
  }
  return false;
}

/** 费用 token 排序值：'5+' 排最后（100），其余按数值。 */
export function costTokenSortValue(value: unknown): number {
  return value === COST_FIVE_PLUS ? 100 : asNumber(value, 0);
}

/** 判断 costs 中是否已选中 token（两边都按 normalizeCostToken 归一化比较）。 */
export function costTokenSelected(costs: unknown, token: unknown): boolean {
  const target = normalizeCostToken(token);
  if (target === null) return false;
  return asArray<unknown>(costs).some((value) => normalizeCostToken(value) === target);
}

/** 费用筛选文案，如 [1, '5+'] → '1 费 / 五费+'。 */
export function costFilterText(costs: unknown): string {
  return asArray<unknown>(costs)
    .map((value) => {
      const token = normalizeCostToken(value);
      if (token === COST_FIVE_PLUS) return '五费+';
      return token === null ? '' : `${token} 费`;
    })
    .filter(Boolean)
    .join(' / ');
}

/** 按搜索（名称/羁绊）与费用数组筛选英雄列表（费用多选：1–5 精确匹配、'5+' 匹配 cost > 5）。 */
export function filterChampions<T extends { name?: unknown; traits?: unknown; cost?: unknown }>(
  list: readonly (T | null | undefined)[] | null | undefined,
  opts?: ChampionFilterOptions | null,
): T[] {
  if (!Array.isArray(list)) return [];
  const o: ChampionFilterOptions = opts ?? {};
  const q = asText(o.query).trim().toLowerCase();
  const costs = asArray<unknown>(o.costs)
    .map((value) => normalizeCostToken(value))
    .filter((value): value is number | '5+' => value !== null);
  const out: T[] = [];
  for (const champ of list) {
    if (!champ || typeof champ !== 'object') continue;
    if (costs.length && !costMatchesFilters(champ.cost, costs)) continue;
    if (q && !championHaystack(champ).includes(q)) continue;
    out.push(champ);
  }
  return out;
}
