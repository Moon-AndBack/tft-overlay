/**
 * 阵容页纯逻辑：搜索过滤 / Tier 分组 / 查找 / 概览模型 / 状态映射 / 对比篮提示
 * （与旧版 comps 页对齐）。无 React / DOM 依赖。
 */
import type { CacheInfo, Comp, CompFilters, CompsMeta } from '../../types';
import { compMatchesQuery, findCompById, groupCompsByTier } from '../../lib/compModel';
import type { CompTierGroup } from '../../lib/compModel';
import { resolveFilters } from '../../lib/filters';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** 容错取 Comp 列表：非数组返回 []，非对象条目跳过。 */
export function normalizeComps(value: unknown): Comp[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Comp => isRecord(item));
}

/** 本地搜索过滤：空/仅空白关键词返回全部；否则按 compMatchesQuery 过滤（名称/主力/灵活位/羁绊/需求徽章名，大小写不敏感）。 */
export function filterComps(list: unknown, search: unknown): Comp[] {
  const all = normalizeComps(list);
  const raw = typeof search === 'string' ? search.trim() : '';
  if (!raw) return all;
  return all.filter((comp) => compMatchesQuery(comp, raw));
}

/** 搜索词规范化：rawQuery 为 trim 后原文，q 为小写关键词（对齐旧 rawQuery / q）。 */
export function normalizeSearch(search: unknown): { rawQuery: string; q: string } {
  const rawQuery = typeof search === 'string' ? search.trim() : '';
  return { rawQuery, q: rawQuery.toLowerCase() };
}

/** 按 Tier 分组（OP → S → A → B → C → D → 未分级；空组省略，组内按 rank 升序，无效 rank 排最后并保持源顺序）。 */
export function groupComps(list: unknown): CompTierGroup<Comp>[] {
  return groupCompsByTier(normalizeComps(list));
}

/** 按 id 查找阵容：列表 → 详情快照 → 详情响应 comp（对齐旧 findComp 优先级）。 */
export function findComp(
  comps: readonly (Comp | null | undefined)[] | null | undefined,
  id: unknown,
  detailComp: Comp | null = null,
  detailDataComp: Comp | null = null,
): Comp | null {
  if (!id) return null;
  const fromList = findCompById(comps, id);
  if (fromList) return fromList;
  if (detailComp && detailComp.id === id) return detailComp;
  if (detailDataComp && detailDataComp.id === id) return detailDataComp;
  return null;
}

/** Tier 分组徽章文字：未分级显示 '–'，其余显示 OP..D。 */
export function tierGroupBadgeText(key: string): string {
  return key === 'none' ? '–' : key;
}

/** Tier 分组标题：label + '阵容'（如“S 级阵容”“未分级阵容”）。 */
export function tierGroupTitle(label: string): string {
  return `${label}阵容`;
}

/** 概览条数据模型（旧 renderOverview 的 parts / tags 数据来源）。 */
export interface OverviewInfo {
  gameCount: number | null;
  updatedAt: string;
  artifactVersion: string;
  newPatchAnalyzing: boolean;
  fromCache: boolean;
}

export function overviewInfo(
  meta: CompsMeta | null | undefined,
  cache: CacheInfo | null | undefined,
): OverviewInfo {
  const m = isRecord(meta) ? meta : null;
  const rawCount = m ? m.gameCount : null;
  const gameCount = typeof rawCount === 'number' && Number.isFinite(rawCount) ? rawCount : null;
  const updatedAt = m && m.updatedAt ? String(m.updatedAt) : '';
  const artifactVersion = m && m.artifactVersion ? String(m.artifactVersion) : '';
  return {
    gameCount,
    updatedAt,
    artifactVersion,
    newPatchAnalyzing: !!(m && m.newPatchAnalyzing),
    fromCache: !!(cache && isRecord(cache) && cache.fromCache),
  };
}

/** 概览条是否无任何可展示内容（隐藏）。 */
export function overviewIsEmpty(info: OverviewInfo): boolean {
  return (
    info.gameCount === null &&
    !info.updatedAt &&
    !info.artifactVersion &&
    !info.newPatchAnalyzing &&
    !info.fromCache
  );
}

/** 对比篮加入失败 toast 文案（旧 handleToggleCompare 逐字）。 */
export const COMPARE_FULL_MESSAGE = '对比篮最多 3 个阵容，请先移出部分阵容';
export const COMPARE_INVALID_MESSAGE = '无法加入对比篮';

export function compareRejectMessage(reason?: string | null): string {
  return reason === 'full' ? COMPARE_FULL_MESSAGE : COMPARE_INVALID_MESSAGE;
}

/** 切换筛选后的候选 filters（补默认值并 trim；不写全局状态）。 */
export function nextFilters(filters: CompFilters, key: keyof CompFilters, value: string): CompFilters {
  return mergeFilters(filters, { [key]: value });
}

/** 合并一批筛选字段并规范化（补默认值 / trim / 空补丁字段丢弃）。 */
export function mergeFilters(filters: CompFilters, patch: Partial<CompFilters>): CompFilters {
  return resolveFilters({ ...filters, ...patch });
}

/**
 * 阵容是否含纹章装备：仅检查主力单位 units[].items[].name 是否含「纹章」。
 * 容忍缺字段 / 非数组等脏数据（按不含处理）。
 */
export function compHasEmblem(comp: Comp): boolean {
  const units: readonly unknown[] = Array.isArray(comp.units) ? comp.units : [];
  return units.some((rawUnit) => {
    if (rawUnit === null || typeof rawUnit !== 'object') return false;
    const items: unknown = (rawUnit as { items?: unknown }).items;
    const list: readonly unknown[] = Array.isArray(items) ? items : [];
    return list.some((rawItem) => {
      if (rawItem === null || typeof rawItem !== 'object') return false;
      const name: unknown = (rawItem as { name?: unknown }).name;
      return typeof name === 'string' && name.includes('纹章');
    });
  });
}

/**
 * 纹章开关（客户端过滤）：includeEmblem=true 原样返回；
 * false 时剔除含纹章装备的阵容。非数组输入返回 []。
 */
export function filterCompsByEmblem(list: unknown, includeEmblem: boolean): Comp[] {
  const all = normalizeComps(list);
  if (includeEmblem) return all;
  return all.filter((comp) => !compHasEmblem(comp));
}

/** 页面状态快照（与 usePageStatus 入参结构一致；阵容页非本地数据页）。 */
export interface PageStatusSnapshot {
  loading: boolean;
  error: string | null;
  cache: CacheInfo | null;
  meta: CompsMeta | null;
  local: false;
  label: '';
}

export interface ListStatusInput {
  loading: boolean;
  error: string | null;
  cache: CacheInfo | null;
  meta: CompsMeta | null;
}

/** 列表视图状态（对齐旧 applyListStatus：error → loading → 正常 cache/meta）。 */
export function buildListStatus(input: ListStatusInput): PageStatusSnapshot {
  if (input.error) {
    return { loading: false, error: input.error, cache: null, meta: null, local: false, label: '' };
  }
  if (input.loading) {
    return { loading: true, error: null, cache: null, meta: null, local: false, label: '' };
  }
  return {
    loading: false,
    error: null,
    cache: input.cache,
    meta: input.meta,
    local: false,
    label: '',
  };
}

/** 详情响应中状态计算需要的字段（CompDetailResponse 结构赋值；容忍脏数据缺 meta/cache）。 */
export interface DetailStatusResponseLike {
  cache?: CacheInfo | null;
  meta?: CompsMeta | null;
}

export interface DetailStatusInput {
  loading: boolean;
  error: string | null;
  response: DetailStatusResponseLike | null;
  listMeta: CompsMeta | null;
}

/**
 * 详情视图状态（对齐旧 loadDetail / applyDetailStatus）：
 * 加载中 → loading；失败 → error；成功 → detail.cache + (detail.meta 回退列表 meta)。
 */
export function buildDetailStatus(input: DetailStatusInput): PageStatusSnapshot {
  if (input.loading) {
    return { loading: true, error: null, cache: null, meta: null, local: false, label: '' };
  }
  if (input.error) {
    return { loading: false, error: input.error, cache: null, meta: null, local: false, label: '' };
  }
  const data = input.response;
  return {
    loading: false,
    error: null,
    cache: data?.cache ?? null,
    meta: data?.meta ?? input.listMeta ?? null,
    local: false,
    label: '',
  };
}
