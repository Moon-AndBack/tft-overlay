/**
 * 搭配推荐页（recommend）纯逻辑（对齐旧版 recommend 与 items 页的合成 helper）。
 * - 装备图鉴归一 / 散件计数 / 可合成成装（配方多重集）
 * - 装备反向使用索引 / 适配阵容聚合排序 / 推荐文案
 * 纯函数、无 React / DOM 依赖。
 */
import type { Comp, Item, ItemRef, Unit } from '../../types';
import { asArray, asNumber, asText } from '../../lib/format';
import { tierKey, tierRank } from '../../lib/tier';

/** 单个散件最多计数。 */
export const MAX_CRAFT_COUNT = 9;

/** 散件 key → 已选数量（不可变快照）。 */
export type CraftCounts = Readonly<Record<string, number>>;

/** 装备图鉴归一结果。 */
export interface NormalizedItemsGuide {
  items: Item[];
  components: Item[];
  compIndex: Map<string, Item>;
  finished: Item[];
}

/** 单条装备使用记录（主力或灵活位）。 */
export interface ItemUsage {
  comp: Comp;
  unit: Unit;
  isFlex: boolean;
}

/** 适配阵容中的单个使用单位。 */
export interface AdaptationUnit {
  unit: Unit;
  isFlex: boolean;
  count: number;
}

/** 某件装备的适配阵容条目。 */
export interface AdaptationEntry {
  comp: Comp;
  uses: number;
  units: AdaptationUnit[];
}

/** 某件装备的适配聚合结果。 */
export interface ItemAdaptations {
  itemKey: string;
  totalUses: number;
  entries: AdaptationEntry[];
}

/** 计数增减结果（纯函数返回新对象）。 */
export interface CraftCountChange {
  counts: CraftCounts;
  changed: boolean;
  hitLimit: boolean;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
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

/** 读取散件计数：容错负数/非数字/缺失，返回非负整数。 */
export function countOf(counts: unknown, key: unknown): number {
  const k = asText(key);
  if (!k) return 0;
  const obj = asObjectRecord(counts);
  if (!obj || !hasOwn(obj, k)) return 0;
  const n = asNumber(obj[k], 0);
  return n > 0 ? Math.floor(n) : 0;
}

/** 所有散件计数总和。 */
export function totalCraftCount(counts: unknown): number {
  const obj = asObjectRecord(counts);
  if (!obj) return 0;
  let total = 0;
  for (const key of Object.keys(obj)) total += countOf(obj, key);
  return total;
}

/** 已选散件汇总（按组件列表顺序输出数量 > 0 的条目）。 */
export function activeCraftComponents(
  components: readonly (Item | null | undefined)[] | null | undefined,
  counts: unknown,
): { comp: Item; count: number }[] {
  const out: { comp: Item; count: number }[] = [];
  for (const comp of asArray<Item>(components)) {
    if (!comp || typeof comp !== 'object') continue;
    const n = countOf(counts, comp.key);
    if (n > 0) out.push({ comp, count: n });
  }
  return out;
}

/**
 * 散件 +1（上限 9）。key 为空返回 invalid；达到上限返回 hitLimit 且 counts 不变。
 */
export function incrementCraftCount(
  counts: CraftCounts,
  rawKey: unknown,
  max: number = MAX_CRAFT_COUNT,
): CraftCountChange {
  const key = asText(rawKey);
  if (!key) return { counts, changed: false, hitLimit: false };
  const cap = Number.isFinite(max) && max > 0 ? Math.floor(max) : MAX_CRAFT_COUNT;
  const cur = countOf(counts, key);
  if (cur >= cap) return { counts, changed: false, hitLimit: true };
  return { counts: { ...counts, [key]: cur + 1 }, changed: true, hitLimit: false };
}

/** 散件 −1；数量 ≤ 1 时移除该 key。 */
export function decrementCraftCount(counts: CraftCounts, rawKey: unknown): CraftCounts {
  const key = asText(rawKey);
  if (!key) return counts;
  const cur = countOf(counts, key);
  if (cur <= 0) return counts;
  if (cur <= 1) {
    const next: Record<string, number> = { ...counts };
    delete next[key];
    return next;
  }
  return { ...counts, [key]: cur - 1 };
}

/** 移除某个散件全部计数。 */
export function removeCraftCount(counts: CraftCounts, rawKey: unknown): CraftCounts {
  const key = asText(rawKey);
  if (!key || countOf(counts, key) <= 0) return counts;
  const next: Record<string, number> = { ...counts };
  delete next[key];
  return next;
}

/** 只保留合法散件 key，返回新对象；无变化时尽量复用原引用。 */
export function pruneCraftCounts(counts: CraftCounts, validKeys: ReadonlySet<string>): CraftCounts {
  let changed = false;
  const next: Record<string, number> = {};
  for (const key of Object.keys(counts)) {
    const n = countOf(counts, key);
    if (n > 0 && validKeys.has(key)) next[key] = n;
    else changed = true;
  }
  return changed ? next : counts;
}

/** 构建散件 key → Item 索引（忽略非法条目，保留首次出现）。 */
export function buildCompIndex(components: unknown): Map<string, Item> {
  const map = new Map<string, Item>();
  for (const raw of asArray<unknown>(components)) {
    if (raw === null || typeof raw !== 'object') continue;
    const item = raw as Item;
    const key = asText(item.key);
    if (key && !map.has(key)) map.set(key, item);
  }
  return map;
}

function refKeyOf(ref: unknown): string {
  const obj = asObjectRecord(ref);
  if (!obj) return '';
  const key = obj.key;
  if (typeof key === 'string') return key;
  if (typeof key === 'number' && Number.isFinite(key)) return String(key);
  return '';
}

/** 可合成成装：非基础件、非 isUncraftable、components 非空且全部能解析为基础散件。 */
export function isCraftableItem(item: unknown, compIndex: ReadonlyMap<string, Item>): boolean {
  if (item === null || typeof item !== 'object') return false;
  const it = item as Item;
  if (it.isUncraftable) return false;
  if (asText(it.category).trim() === 'component') return false;
  const refs = asArray<unknown>(it.components);
  if (!refs.length) return false;
  if (!(compIndex instanceof Map) || !compIndex.size) return false;
  return refs.every((c) => {
    if (c === null || typeof c !== 'object') return false;
    const key = refKeyOf(c);
    return !!key && compIndex.has(key);
  });
}

/** 从 items 中筛出可合成成装（按 key 去重，保持顺序）。 */
export function finishedItemsOf(items: unknown, compIndex: ReadonlyMap<string, Item>): Item[] {
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const raw of asArray<unknown>(items)) {
    if (!isCraftableItem(raw, compIndex)) continue;
    const it = raw as Item;
    const key = asText(it.key);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

/** 某件装备所需散件数量表（保留重复项，如双大剑 → { 大剑 key: 2 }）。 */
export function itemNeedCounts(item: unknown): Record<string, number> {
  const need: Record<string, number> = {};
  if (item === null || typeof item !== 'object') return need;
  const refs = asArray<unknown>((item as Item).components);
  for (const ref of refs) {
    const k = refKeyOf(ref);
    if (!k) continue;
    const prev = hasOwn(need, k) ? need[k] : 0;
    need[k] = prev + 1;
  }
  return need;
}

/** counts: 散件 key → 数量；判断已选散件是否满足该装备配方（多重集）。 */
export function canCraftFromCounts(item: unknown, counts: unknown): boolean {
  if (item === null || typeof item !== 'object') return false;
  const it = item as Item;
  if (it.isUncraftable) return false;
  const refs = asArray<unknown>(it.components);
  if (!refs.length) return false;
  const need = itemNeedCounts(it);
  const keys = Object.keys(need);
  if (!keys.length) return false;
  return keys.every((k) => countOf(counts, k) >= need[k]);
}

/** 按散件数量多重集实时筛选可合成成装（全为 0 时返回 []）。 */
export function craftableFromCounts(finished: unknown, counts: unknown): Item[] {
  const c = asObjectRecord(counts);
  if (!c) return [];
  const any = Object.keys(c).some((k) => countOf(c, k) > 0);
  if (!any) return [];
  return asArray<Item>(finished).filter((it) => canCraftFromCounts(it, c));
}

/** 归一化装备图鉴响应（items / components / compIndex / finished）。 */
export function normalizeItemsGuide(raw: unknown): NormalizedItemsGuide {
  const d = asObjectRecord(raw) ?? {};
  const items = asArray<Item>(d.items);
  let rawComponents = asArray<unknown>(d.components);
  if (!rawComponents.length) {
    rawComponents = items.filter(
      (it) => it !== null && typeof it === 'object' && asText(it.category).trim() === 'component',
    );
  }
  const seen = new Set<string>();
  const components: Item[] = [];
  for (const rawComp of rawComponents) {
    if (rawComp === null || typeof rawComp !== 'object') continue;
    const item = rawComp as Item;
    const key = asText(item.key);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    components.push(item);
  }
  const compIndex = buildCompIndex(components);
  const finished = finishedItemsOf(items, compIndex);
  return { items, components, compIndex, finished };
}

/** 反向索引：装备 key → [{ comp, unit, isFlex }]（units 与 flexUnits 均计入）。 */
export function indexItemUsages(compList: unknown): Map<string, ItemUsage[]> {
  const index = new Map<string, ItemUsage[]>();
  for (const rawComp of asArray<unknown>(compList)) {
    if (rawComp === null || typeof rawComp !== 'object') continue;
    const comp = rawComp as Comp;
    const pools: { units: unknown; isFlex: boolean }[] = [
      { units: comp.units, isFlex: false },
      { units: comp.flexUnits, isFlex: true },
    ];
    for (const pool of pools) {
      for (const rawUnit of asArray<unknown>(pool.units)) {
        if (rawUnit === null || typeof rawUnit !== 'object') continue;
        const unit = rawUnit as Unit;
        for (const rawRef of asArray<unknown>(unit.items)) {
          if (rawRef === null || typeof rawRef !== 'object') continue;
          const key = asText((rawRef as ItemRef).key);
          if (!key) continue;
          const usage: ItemUsage = { comp, unit, isFlex: pool.isFlex };
          const existing = index.get(key);
          if (existing) existing.push(usage);
          else index.set(key, [usage]);
        }
      }
    }
  }
  return index;
}

interface InternalAdaptationEntry {
  comp: Comp;
  uses: number;
  units: AdaptationUnit[];
  unitMap: Map<string, AdaptationUnit>;
}

/**
 * 汇总某件装备的适配阵容：按阵容聚合出现次数（uses）与使用单位；
 * 排序：Tier（S→D→未分级）→ 出现次数降序 → rank 升序 → 评分降序。
 */
export function buildAdaptations(
  itemKey: unknown,
  usageIndex: ReadonlyMap<string, ItemUsage[]> | null | undefined,
): ItemAdaptations {
  const key = asText(itemKey);
  const list = key && usageIndex && typeof usageIndex.get === 'function' ? asArray<ItemUsage>(usageIndex.get(key)) : [];
  const byComp = new Map<string, InternalAdaptationEntry>();
  for (const m of list) {
    if (!m || typeof m !== 'object' || !m.comp || typeof m.comp !== 'object') continue;
    const comp = m.comp;
    const cid = asText(comp.id) || `__anon_${byComp.size}`;
    let entry = byComp.get(cid);
    if (!entry) {
      entry = { comp, uses: 0, units: [], unitMap: new Map() };
      byComp.set(cid, entry);
    }
    entry.uses += 1;
    const u = m.unit && typeof m.unit === 'object' ? m.unit : ({} as Unit);
    const uid = asText(u.key) || asText(u.name) || '?';
    let ue = entry.unitMap.get(uid);
    if (!ue) {
      ue = { unit: u, isFlex: !!m.isFlex, count: 0 };
      entry.unitMap.set(uid, ue);
      entry.units.push(ue);
    }
    ue.count += 1;
    if (!m.isFlex && ue.isFlex) {
      ue.isFlex = false;
      ue.unit = u;
    }
  }
  const entries = Array.from(byComp.values());
  entries.sort((a, b) => {
    const ta = tierRank(a.comp.tier);
    const tb = tierRank(b.comp.tier);
    if (ta !== tb) return ta - tb;
    if (b.uses !== a.uses) return b.uses - a.uses;
    const ra = compRankNum(a.comp);
    const rb = compRankNum(b.comp);
    if (ra !== rb) return ra - rb;
    return compScore(b.comp) - compScore(a.comp);
  });
  entries.forEach((e) => {
    e.units.sort((a, b) => {
      const fa = a.isFlex ? 1 : 0;
      const fb = b.isFlex ? 1 : 0;
      if (fa !== fb) return fa - fb;
      const ca = a.unit && a.unit.isCore ? 1 : 0;
      const cb = b.unit && b.unit.isCore ? 1 : 0;
      if (ca !== cb) return cb - ca;
      return b.count - a.count;
    });
  });
  const clean: AdaptationEntry[] = entries.map((e) => ({ comp: e.comp, uses: e.uses, units: e.units }));
  return { itemKey: key, totalUses: list.length, entries: clean };
}

/** 生成“推荐做 X（适配 S 级阵容 Y 的核心 Z）”文案；无适配时给通用提示。 */
export function craftAdviceText(
  item: unknown,
  adapt: Pick<ItemAdaptations, 'entries'> | null | undefined,
): string {
  const itemObj = asObjectRecord(item);
  const name = asText(itemObj?.name) || '该装备';
  const entries = adapt && Array.isArray(adapt.entries) ? adapt.entries : [];
  if (!entries.length) {
    return `推荐做「${name}」：暂无阵容数据使用该装备，可作通用备选。`;
  }
  const top = entries[0];
  const ue = top.units[0] ?? { unit: {} as Unit, isFlex: false, count: 0 };
  const comp = top.comp ?? ({} as Comp);
  const compName = asText(comp.name) || '未命名阵容';
  const tier = tierKey(comp.tier);
  const tierText = tier ? `${tier} 级` : '未分级';
  const uname = asText(ue.unit && ue.unit.name) || '未知英雄';
  const roleLabel = ue.isFlex ? '灵活位' : ue.unit && ue.unit.isCore ? '核心' : '主力';
  return `推荐做「${name}」（适配 ${tierText}阵容「${compName}」的${roleLabel} ${uname}）`;
}
