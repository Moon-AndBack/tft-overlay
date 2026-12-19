/**
 * 装备合成速查 / 全部装备图鉴纯逻辑（1:1 对齐旧版 items 页同名 helper）。
 * 不依赖 React / DOM / 网络。
 */
import type { CacheInfo, Item, ItemRef, ItemsGuideResponse, SimpleMeta } from '../../types';
import { asArray, asNumber, asText } from '../../lib/format';
import { itemCategoryLabel } from '../../lib/labels';

export const CATEGORY_ORDER = [
  'component',
  'core',
  'radiant',
  'artifact',
  'emblem',
  'support',
  'synergy',
  'misc',
] as const;

export const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  component: itemCategoryLabel('component'),
  core: itemCategoryLabel('core'),
  radiant: itemCategoryLabel('radiant'),
  artifact: itemCategoryLabel('artifact'),
  emblem: itemCategoryLabel('emblem'),
  support: itemCategoryLabel('support'),
  synergy: itemCategoryLabel('synergy'),
  misc: itemCategoryLabel('misc'),
};

export type ItemInput = Partial<Item> | null | undefined;

/** 规范化类别：文本 trim，空值回退 'misc'（不改大小写）。 */
export function normCategory(cat: unknown): string {
  const k = asText(cat).trim();
  return k || 'misc';
}

/** 类别中文标签（统一来自 lib/labels.ts）；未知类别回退规范化后的原始 key。 */
export function categoryLabel(cat: unknown): string {
  const key = normCategory(cat);
  return itemCategoryLabel(key) || key;
}

export function buildCompIndex(
  components: readonly (ItemInput)[] | null | undefined,
): Map<string, Item> {
  const map = new Map<string, Item>();
  asArray<ItemInput>(components).forEach((c) => {
    if (c && typeof c === 'object' && typeof c.key === 'string' && c.key && !map.has(c.key)) {
      map.set(c.key, c as Item);
    }
  });
  return map;
}

/** 可合成成装：非基础件、非 isUncraftable、components 非空且全部能解析为基础散件。 */
export function isCraftableItem(item: ItemInput, compIndex: Map<string, Item> | null | undefined): boolean {
  if (!item || typeof item !== 'object' || item.isUncraftable) return false;
  if (normCategory(item.category) === 'component') return false;
  const refs = asArray<Partial<ItemRef> | null | undefined>(item.components);
  if (!refs.length) return false;
  if (!(compIndex instanceof Map) || !compIndex.size) return false;
  return refs.every((c) => !!(c && c.key && compIndex.has(c.key)));
}

export function finishedItemsOf(
  items: readonly ItemInput[] | null | undefined,
  compIndex: Map<string, Item> | null | undefined,
): Item[] {
  const seen = new Set<string>();
  const out: Item[] = [];
  asArray<ItemInput>(items).forEach((it) => {
    if (!it || !isCraftableItem(it, compIndex) || !it.key || seen.has(it.key)) return;
    seen.add(it.key);
    out.push(it as Item);
  });
  return out;
}

/** 某件装备所需散件数量表（保留重复项，如双大剑 → { 大剑 key: 2 }）。 */
export function itemNeedCounts(item: Pick<Item, 'components'> | null | undefined): Record<string, number> {
  const need: Record<string, number> = {};
  asArray<Partial<ItemRef> | null | undefined>(item && item.components).forEach((c) => {
    const k = c && c.key;
    if (!k) return;
    need[k] = (need[k] || 0) + 1;
  });
  return need;
}

/** counts: { componentKey: number }；判断已选散件数量能否凑出该装备（多重集比较）。 */
export function canCraftFromCounts(
  item: ItemInput,
  counts: Record<string, number> | null | undefined,
): boolean {
  if (!item || typeof item !== 'object' || item.isUncraftable) return false;
  const refs = asArray<Partial<ItemRef> | null | undefined>(item.components);
  if (!refs.length) return false;
  const need = itemNeedCounts(item as Pick<Item, 'components'>);
  const keys = Object.keys(need);
  if (!keys.length) return false;
  const have = counts && typeof counts === 'object' ? counts : {};
  return keys.every((k) => asNumber(have[k], 0) >= need[k]);
}

export function craftableFromCounts(
  finished: readonly ItemInput[] | null | undefined,
  counts: Record<string, number> | null | undefined,
): Item[] {
  const c = counts && typeof counts === 'object' ? counts : {};
  const any = Object.keys(c).some((k) => asNumber(c[k], 0) > 0);
  if (!any) return [];
  return asArray<ItemInput>(finished).filter((it) => canCraftFromCounts(it, c)) as Item[];
}

/** 两件指定散件（可相同）恰好合成的成装列表（配方多重集完全相等，且配方长度恰为 2）。 */
export function pickPairMatches(
  finished: readonly ItemInput[] | null | undefined,
  keyA: string | null | undefined,
  keyB: string | null | undefined,
): Item[] {
  if (!keyA || !keyB) return [];
  const need: Record<string, number> = {};
  need[keyA] = (need[keyA] || 0) + 1;
  need[keyB] = (need[keyB] || 0) + 1;
  const needKeys = Object.keys(need).sort();
  return asArray<ItemInput>(finished).filter((it) => {
    if (!it) return false;
    const refs = asArray<Partial<ItemRef> | null | undefined>(it.components);
    if (refs.length !== 2) return false;
    const got = itemNeedCounts(it as Pick<Item, 'components'>);
    const gotKeys = Object.keys(got).sort();
    if (gotKeys.length !== needKeys.length) return false;
    for (let i = 0; i < needKeys.length; i++) {
      if (gotKeys[i] !== needKeys[i]) return false;
      if (got[gotKeys[i]] !== need[needKeys[i]]) return false;
    }
    return true;
  }) as Item[];
}

export function itemsUsingComponent(
  finished: readonly ItemInput[] | null | undefined,
  compKey: string | null | undefined,
): Item[] {
  if (!compKey) return [];
  return asArray<ItemInput>(finished).filter((it) => {
    if (!it) return false;
    return asArray<Partial<ItemRef> | null | undefined>(it.components).some((c) => !!(c && c.key === compKey));
  }) as Item[];
}

export function filterItemsByName<T extends ItemInput>(
  items: readonly T[] | null | undefined,
  query: unknown,
): T[] {
  const q = asText(query).trim().toLowerCase();
  if (!q) return asArray<T>(items);
  return asArray<T>(items).filter(
    (it) => !!it && asText(it && it.name).toLowerCase().indexOf(q) >= 0,
  );
}

export interface ItemCategoryGroup {
  key: string;
  label: string;
  items: Item[];
}

/** 固定 8 类顺序分组（仅保留非空组），未知类别按出现顺序追加在末尾。 */
export function groupItemsByCategory(items: readonly ItemInput[] | null | undefined): ItemCategoryGroup[] {
  const buckets = new Map<string, Item[]>();
  asArray<ItemInput>(items).forEach((it) => {
    if (!it || typeof it !== 'object') return;
    const key = normCategory(it.category);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(it as Item);
    else buckets.set(key, [it as Item]);
  });
  const knownOrder = CATEGORY_ORDER as readonly string[];
  const known = knownOrder.filter((k) => buckets.has(k));
  const extras = Array.from(buckets.keys()).filter((k) => knownOrder.indexOf(k) < 0);
  return known.concat(extras).map((k) => ({
    key: k,
    label: categoryLabel(k),
    items: buckets.get(k) || [],
  }));
}

/** 装备图鉴响应归一化结果（对应旧 applyItemsResponse 的数据部分）。 */
export interface GuideModel {
  items: Item[];
  components: Item[];
  compIndex: Map<string, Item>;
  finished: Item[];
  itemByKey: Map<string, Item>;
  meta: SimpleMeta | null;
  cache: CacheInfo | null;
}

export function createEmptyGuideModel(): GuideModel {
  return {
    items: [],
    components: [],
    compIndex: new Map<string, Item>(),
    finished: [],
    itemByKey: new Map<string, Item>(),
    meta: null,
    cache: null,
  };
}

/**
 * 归一化装备图鉴响应：
 * - components 为空时回退取 items 中 category === 'component' 的项，并按 key 去重（保留首个）；
 * - finished 为全部可合成成装（按 key 去重）；
 * - itemByKey 先放基础散件再放 items（items 后写覆盖同 key）。
 */
export function buildGuideModel(response: ItemsGuideResponse | null | undefined): GuideModel {
  if (!response || typeof response !== 'object') return createEmptyGuideModel();
  const items = asArray<Item>(response.items);
  let compList = asArray<Item>(response.components);
  if (!compList.length) {
    compList = items.filter((it) => !!it && normCategory(it.category) === 'component');
  }
  const seen = new Set<string>();
  const components: Item[] = [];
  compList.forEach((c) => {
    if (c && typeof c === 'object' && c.key && !seen.has(c.key)) {
      seen.add(c.key);
      components.push(c);
    }
  });
  const compIndex = buildCompIndex(components);
  const finished = finishedItemsOf(items, compIndex);
  const itemByKey = new Map<string, Item>();
  components.forEach((c) => {
    itemByKey.set(c.key, c);
  });
  items.forEach((it) => {
    if (it && it.key) itemByKey.set(it.key, it);
  });
  const meta = response.meta && typeof response.meta === 'object' ? response.meta : null;
  const cache = response.cache && typeof response.cache === 'object' ? response.cache : null;
  return { items, components, compIndex, finished, itemByKey, meta, cache };
}
