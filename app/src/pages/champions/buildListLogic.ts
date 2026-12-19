/**
 * 英雄详情 / 合成推荐「出装排行」列表纯逻辑（按 op.gg 页面模型重做）。
 * - 两个来源 tab：套装 = detail.builds（三件套）；单装 = detail.singleItems（全部单件，含 component/support 等）。
 * - 两个 tab 共用类别筛选：固定顺序 core / artifact / radiant / support / emblem，只列出源数据中实际出现的类别；
 *   component / misc / synergy 不进入筛选项（只在「全部」中展示）。多选为 OR；未选任何类别 = 全部。
 * - 默认排序：场次 itemCount 降序；支持 4 列排序 + 升/降切换；搜索按装备名大小写不敏感；每页 20 条。
 */
import type { BuildListTabKey, ItemBuild } from '../../types';
import { asArray, asText } from '../../lib/format';
import { itemCategoryLabel } from '../../lib/labels';
import { isRecord } from './championLogic';

export type BuildTabKey = BuildListTabKey;
export type BuildSource = 'builds' | 'singleItems';
export type BuildCategory = 'core' | 'artifact' | 'radiant' | 'support' | 'emblem';
export type BuildSortKey = 'count' | 'placement' | 'top4' | 'win';
export type SortDir = 'asc' | 'desc';

export interface BuildTabDef {
  key: BuildTabKey;
  label: string;
  source: BuildSource;
}

/** 两个来源 tab：套装 = builds；单装 = singleItems。 */
export const BUILD_TABS: readonly BuildTabDef[] = [
  { key: 'builds', label: '套装', source: 'builds' },
  { key: 'items', label: '单装', source: 'singleItems' },
];

/** 类别固定顺序（不含 component；component 只在「全部」中出现）。 */
export const CATEGORY_ORDER: readonly BuildCategory[] = ['core', 'artifact', 'radiant', 'support', 'emblem'];

export const CATEGORY_LABELS: Readonly<Record<BuildCategory, string>> = {
  core: itemCategoryLabel('core'),
  artifact: itemCategoryLabel('artifact'),
  radiant: itemCategoryLabel('radiant'),
  support: itemCategoryLabel('support'),
  emblem: itemCategoryLabel('emblem'),
};

export const SORT_LABELS: Readonly<Record<BuildSortKey, string>> = {
  count: '场次',
  placement: '平均名次',
  top4: '前四率',
  win: '胜率',
};

export const PAGE_SIZE = 20;
export const DEFAULT_SORT_KEY: BuildSortKey = 'count';
export const DEFAULT_SORT_DIR: SortDir = 'desc';

/** 有源数据但筛选/搜索无结果时的空态文案。 */
export const BUILD_EMPTY_RESULT_TEXT = '没有符合条件的装备数据';
export const BUILD_EMPTY_SOURCE_TEXT: Readonly<Record<BuildTabKey, string>> = {
  builds: '暂无套装数据',
  items: '暂无单装数据',
};
export const BUILD_EMPTY_DESC = 'op.gg 未返回该英雄的出装统计，可稍后刷新重试。';

/** tabKey 归一化：未知/空回退首个 tab（builds）。 */
export function findBuildTab(tabKey: unknown): BuildTabDef {
  const key = asText(tabKey).trim();
  return BUILD_TABS.find((tab) => tab.key === key) ?? BUILD_TABS[0];
}

/** 类别字符串规范化（trim + 小写）。 */
export function normalizeCategory(value: unknown): string {
  return asText(value).trim().toLowerCase();
}

function isBuildCategory(value: string): value is BuildCategory {
  return (CATEGORY_ORDER as readonly string[]).includes(value);
}

/** 把任意入参归一化为合法类别数组（去重、按 CATEGORY_ORDER 固定顺序、丢弃未知类别）。 */
export function normalizeCategories(input: unknown): BuildCategory[] {
  const rawList: unknown[] = Array.isArray(input) ? input : input === null || input === undefined ? [] : [input];
  const set = new Set<BuildCategory>();
  for (const raw of rawList) {
    const category = normalizeCategory(raw);
    if (isBuildCategory(category)) set.add(category);
  }
  return CATEGORY_ORDER.filter((category) => set.has(category));
}

function isBuildRow(row: unknown): row is ItemBuild {
  return row !== null && typeof row === 'object';
}

/** 某个来源 tab 的源数据行（保留源顺序；非法条目丢弃）。 */
export function buildSourceRows(detailData: unknown, tabKey: unknown): ItemBuild[] {
  const d = isRecord(detailData) ? detailData : {};
  const tab = findBuildTab(tabKey);
  const raw = tab.source === 'builds' ? d.builds : d.singleItems;
  return asArray<unknown>(raw).filter(isBuildRow);
}

/** 两个 tab 各自的源条目数（不筛类别）。 */
export function buildTabCounts(detailData: unknown): Record<BuildTabKey, number> {
  return {
    builds: buildSourceRows(detailData, 'builds').length,
    items: buildSourceRows(detailData, 'items').length,
  };
}

/** 单件分类：取 singleItems[].items[0].category（trim + 小写；缺失返回 ''）。 */
export function singleItemCategoryOf(row: unknown): string {
  const r = isRecord(row) ? row : {};
  const first = asArray<unknown>(r.items)[0];
  return isRecord(first) ? normalizeCategory(first.category) : '';
}

/** 三件套行内全部装备的已知类别（并集，按 CATEGORY_ORDER 排序）。 */
export function buildRowCategories(row: unknown): BuildCategory[] {
  const r = isRecord(row) ? row : {};
  const found = new Set<BuildCategory>();
  for (const ref of asArray<unknown>(r.items)) {
    if (!isRecord(ref)) continue;
    const category = normalizeCategory(ref.category);
    if (isBuildCategory(category)) found.add(category);
  }
  return CATEGORY_ORDER.filter((category) => found.has(category));
}

/**
 * 当前 tab 源数据里实际出现过的类别，按固定顺序返回。
 * 套装 = 三件套 items[].category 并集；单装 = 单件 items[0].category；
 * 只保留 5 个可筛选类别（component / misc / synergy 等自动排除）。
 */
export function availableCategories(tabKey: unknown, rows: readonly unknown[]): BuildCategory[] {
  const tab = findBuildTab(tabKey);
  const found = new Set<BuildCategory>();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    if (tab.key === 'builds') {
      for (const category of buildRowCategories(row)) found.add(category);
    } else {
      const category = singleItemCategoryOf(row);
      if (isBuildCategory(category)) found.add(category);
    }
  }
  return CATEGORY_ORDER.filter((category) => found.has(category));
}

/**
 * 类别筛选（多选 OR；未选任何类别 = 全部）：
 * 套装：保留任一装备 category 属于所选集合的三件套；单装：单件 items[0].category ∈ 所选集合。
 */
export function filterBuildRows(
  rows: readonly ItemBuild[],
  tabKey: unknown,
  selectedCategories?: unknown,
): ItemBuild[] {
  const list = asArray<ItemBuild>(rows);
  const selected = normalizeCategories(selectedCategories);
  if (selected.length === 0) return list.slice();
  const tab = findBuildTab(tabKey);
  if (tab.key === 'builds') {
    return list.filter((row) => buildRowCategories(row).some((category) => selected.includes(category)));
  }
  return list.filter((row) => {
    const category = singleItemCategoryOf(row);
    return isBuildCategory(category) && selected.includes(category);
  });
}

/** 按装备名搜索：任一装备 name 包含关键词（大小写不敏感，trim）；空 = 全部。 */
export function searchBuildRows(rows: readonly ItemBuild[], query: unknown): ItemBuild[] {
  const list = asArray<ItemBuild>(rows);
  const keyword = asText(query).trim().toLowerCase();
  if (!keyword) return list.slice();
  return list.filter((row) =>
    asArray<unknown>(row.items).some((ref) => isRecord(ref) && asText(ref.name).toLowerCase().includes(keyword)),
  );
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function countOf(row: unknown): number {
  const r = isRecord(row) ? row : {};
  const n = numberOrNull(r.itemCount);
  return n === null ? 0 : n;
}

/** 排序指标值；无效（缺失/非数字/平均名次 <= 0）返回 null（始终排在有效值之后）。 */
function metricOf(row: unknown, key: BuildSortKey): number | null {
  const r = isRecord(row) ? row : {};
  if (key === 'count') return countOf(row);
  if (key === 'placement') {
    const n = numberOrNull(r.avgPlacement);
    return n !== null && n > 0 ? n : null;
  }
  if (key === 'top4') return numberOrNull(r.top4Rate);
  return numberOrNull(r.winRate);
}

export function normalizeSortKey(value: unknown): BuildSortKey {
  const key = asText(value).trim().toLowerCase();
  return key === 'count' || key === 'placement' || key === 'top4' || key === 'win' ? key : DEFAULT_SORT_KEY;
}

export function normalizeSortDir(value: unknown): SortDir {
  return asText(value).trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
}

/** 切换排序列时的默认方向：平均名次升序最优，其余（场次/前四率/胜率）降序最优。 */
export function defaultDirForSort(key: BuildSortKey): SortDir {
  return key === 'placement' ? 'asc' : 'desc';
}

/**
 * 排序：dir 为字面升/降序（asc 升序、desc 降序），默认 key='count', dir='desc'。
 * 无效主指标始终排后；主指标并列时按 itemCount 降序；再并列保持源顺序（稳定）。
 */
export function sortBuildRows(
  rows: readonly ItemBuild[],
  key: BuildSortKey = DEFAULT_SORT_KEY,
  dir: SortDir = DEFAULT_SORT_DIR,
): ItemBuild[] {
  const list = asArray<ItemBuild>(rows);
  const sortKey = normalizeSortKey(key);
  const ascending = normalizeSortDir(dir) === 'asc';
  const indexed = list.map((row, index) => ({
    row,
    index,
    value: metricOf(row, sortKey),
    count: countOf(row),
  }));
  indexed.sort((a, b) => {
    const aValid = a.value !== null;
    const bValid = b.value !== null;
    if (aValid !== bValid) return aValid ? -1 : 1;
    if (aValid && bValid && a.value !== b.value) {
      return ascending ? (a.value as number) - (b.value as number) : (b.value as number) - (a.value as number);
    }
    if (a.count !== b.count) return b.count - a.count;
    return a.index - b.index;
  });
  return indexed.map((entry) => entry.row);
}

export interface PageResult<T> {
  /** 当前页码（1-based，已 clamp 到 1..totalPages） */
  page: number;
  totalPages: number;
  /** 当前页在完整列表中的起始下标（0-based，含） */
  start: number;
  /** 当前页结束下标（0-based，不含） */
  end: number;
  rows: T[];
}

/** 分页：每页 20 条；页码 1-based，越界 clamp（空列表 totalPages=1、page=1）。 */
export function paginate<T>(rows: readonly T[], page: unknown = 1): PageResult<T> {
  const list = Array.isArray(rows) ? rows : [];
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const parsed = Math.floor(asNumberLike(page));
  const current = Math.min(totalPages, Math.max(1, parsed));
  const start = (current - 1) * PAGE_SIZE;
  const end = Math.min(list.length, start + PAGE_SIZE);
  return { page: current, totalPages, start, end, rows: list.slice(start, end) };
}

function asNumberLike(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : 1;
}

export interface BuildViewInput {
  detail: unknown;
  tab?: unknown;
  categories?: unknown;
  query?: unknown;
  sortKey?: unknown;
  sortDir?: unknown;
  page?: unknown;
}

export interface BuildView {
  tab: BuildTabDef;
  counts: Record<BuildTabKey, number>;
  /** 当前 tab 的源数据（未筛选、源顺序） */
  sourceRows: ItemBuild[];
  /** 当前 tab 源数据里实际出现的可筛选类别（固定顺序） */
  available: BuildCategory[];
  /** 归一化且限定在 available 内的当前选中类别 */
  selected: BuildCategory[];
  /** 经类别 + 搜索 + 排序后的全部匹配行（未分页） */
  matched: ItemBuild[];
  total: number;
  page: number;
  totalPages: number;
  start: number;
  end: number;
  /** 当前页行 */
  rows: ItemBuild[];
  isEmptySource: boolean;
  isEmptyResult: boolean;
}

/** 组合视图：源数据 → 可选类别 → 类别/搜索过滤 → 排序 → 分页。 */
export function computeBuildView(input: BuildViewInput): BuildView {
  const tab = findBuildTab(input.tab);
  const counts = buildTabCounts(input.detail);
  const sourceRows = buildSourceRows(input.detail, tab.key);
  const available = availableCategories(tab.key, sourceRows);
  const selected = normalizeCategories(input.categories).filter((category) => available.includes(category));
  const filtered = filterBuildRows(sourceRows, tab.key, selected);
  const searched = searchBuildRows(filtered, input.query);
  const matched = sortBuildRows(searched, normalizeSortKey(input.sortKey), normalizeSortDir(input.sortDir));
  const paged = paginate(matched, input.page);
  return {
    tab,
    counts,
    sourceRows,
    available,
    selected,
    matched,
    total: matched.length,
    page: paged.page,
    totalPages: paged.totalPages,
    start: paged.start,
    end: paged.end,
    rows: paged.rows,
    isEmptySource: sourceRows.length === 0,
    isEmptyResult: sourceRows.length > 0 && matched.length === 0,
  };
}

/** 平均名次展示：有效正数固定 2 位小数，否则 '—'。 */
export function formatAvgPlacement(value: unknown): string {
  const n = numberOrNull(value);
  return n !== null && n > 0 ? n.toFixed(2) : '—';
}
