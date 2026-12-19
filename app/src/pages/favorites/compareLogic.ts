/**
 * 收藏 / 对比页纯逻辑（对齐旧版 favorites 页）：
 * - 候选并集：全部收藏在前，对比篮中未收藏的追加（按 comp.id 去重）
 * - 对比选择：首次进入对比篮有效项优先（≤3），空则默认候选前 3；后续过滤失效项并截断到 3
 * - 点选切换：已选移除 / 未选追加 / 满 3 拒绝（不写回对比篮）
 * - 对比表模型：共同羁绊（计数不同显示 a/b）、独有 / 部分共有羁绊、共同主力英雄、统计行文本
 */
import type { Comp, Trait, Unit } from '../../types';
import { asNumber, asText, fixed, int, pct } from '../../lib/format';

/** 对比视图最多选择 3 个阵容。 */
export const MAX_COMPARE_PICK = 3;

/** 对比候选：收藏条目或对比篮带入的纯对比项。 */
export interface CompareCandidate {
  comp: Comp;
  savedAt: string | null;
  favorite: boolean;
  inBasket: boolean;
}

/** 共同羁绊：默认显示 trait.count；各阵容计数不同时显示 "a/b(/c)"。 */
export interface CommonTrait {
  trait: Trait;
  countText?: string;
}

/** 对比表纯模型（顺序与已选阵容列表一致）。 */
export interface CompareModel {
  common: CommonTrait[];
  uniques: Trait[][];
  partials: Trait[][];
  sharedHeroes: Set<string>;
}

/** 点选切换结果；rejectedFull=true 表示已满 3 个（调用方 toast 提示）。 */
export interface TogglePickResult {
  selection: string[];
  rejectedFull: boolean;
}

/** 对比表数值行（不含 Tier 徽章行）。 */
export interface CompareStatRow {
  label: string;
  value: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isCompLike(value: unknown): value is Comp {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && value.id.length > 0;
}

function isTraitLike(value: unknown): value is Trait {
  return isRecord(value);
}

function isUnitLike(value: unknown): value is Unit {
  return isRecord(value);
}

/** 羁绊去重键：key 优先，缺失回退 name；非对象/空键返回 ''。 */
export function compareTraitKey(trait: unknown): string {
  if (!isRecord(trait)) return '';
  return asText(trait.key) || asText(trait.name);
}

/** 英雄匹配键：key 优先，缺失回退 name；非对象/空键返回 ''。 */
export function compareUnitKey(unit: unknown): string {
  if (!isRecord(unit)) return '';
  return asText(unit.key) || asText(unit.name);
}

/**
 * 对比候选 = 全部收藏 ∪ 对比篮（按 comp.id 去重，收藏在前，纯对比篮追加）。
 * 收藏项保留 savedAt 并标记 inBasket；纯对比篮候选 savedAt=null、favorite=false。
 */
export function getCompareCandidates(
  entries: unknown,
  basket: unknown,
): CompareCandidate[] {
  const basketIds = new Set<string>();
  const basketList = Array.isArray(basket) ? basket : [];
  for (const comp of basketList) {
    if (isCompLike(comp)) basketIds.add(comp.id);
  }

  const map = new Map<string, CompareCandidate>();
  const entryList = Array.isArray(entries) ? entries : [];
  for (const rawEntry of entryList) {
    if (!isRecord(rawEntry)) continue;
    const comp: unknown = rawEntry.comp;
    if (!isCompLike(comp)) continue;
    const rawSavedAt: unknown = rawEntry.savedAt;
    const savedAt = typeof rawSavedAt === 'string' && rawSavedAt ? rawSavedAt : null;
    map.set(comp.id, {
      comp,
      savedAt,
      favorite: true,
      inBasket: basketIds.has(comp.id),
    });
  }

  for (const comp of basketList) {
    if (!isCompLike(comp)) continue;
    const existing = map.get(comp.id);
    if (existing) {
      existing.inBasket = true;
    } else {
      map.set(comp.id, { comp, savedAt: null, favorite: false, inBasket: true });
    }
  }

  return Array.from(map.values());
}

/**
 * 解析当前生效的对比选择：
 * - selection 非数组（首次进入）：优先按 basketIds 顺序取有效且不重复的 ≤max 项；
 *   若一个都没有，则取候选中前 max 个。
 * - selection 为数组：过滤失效 id 并截断到 max（空数组保持为空，不再默认补选）。
 */
export function resolveCompareSelection(
  selection: readonly unknown[] | null | undefined,
  candidates: readonly CompareCandidate[] | null | undefined,
  basketIds: readonly unknown[] | null | undefined,
  max: number = MAX_COMPARE_PICK,
): string[] {
  const candList = Array.isArray(candidates) ? candidates : [];
  const valid = new Set<string>();
  for (const cand of candList) {
    if (cand && cand.comp && typeof cand.comp.id === 'string' && cand.comp.id) {
      valid.add(cand.comp.id);
    }
  }
  const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : MAX_COMPARE_PICK;

  if (!Array.isArray(selection)) {
    const picked: string[] = [];
    const basket = Array.isArray(basketIds) ? basketIds : [];
    for (const rawId of basket) {
      if (picked.length >= limit) break;
      const id = typeof rawId === 'string' ? rawId : '';
      if (id && valid.has(id) && picked.indexOf(id) < 0) picked.push(id);
    }
    if (!picked.length) {
      for (const cand of candList) {
        if (picked.length >= limit) break;
        const id = cand && cand.comp ? cand.comp.id : '';
        if (id && valid.has(id) && picked.indexOf(id) < 0) picked.push(id);
      }
    }
    return picked;
  }

  return selection.filter((id): id is string => typeof id === 'string' && valid.has(id)).slice(0, limit);
}

/** 对比视图本地点选：已选 → 移除；未选 → 追加（满 max 拒绝并标记 rejectedFull）。 */
export function toggleComparePick(
  selection: readonly unknown[] | null | undefined,
  id: unknown,
  max: number = MAX_COMPARE_PICK,
): TogglePickResult {
  const current: string[] = Array.isArray(selection)
    ? selection.filter((item): item is string => typeof item === 'string')
    : [];
  if (typeof id !== 'string' || !id) return { selection: current, rejectedFull: false };
  const idx = current.indexOf(id);
  if (idx >= 0) {
    current.splice(idx, 1);
    return { selection: current, rejectedFull: false };
  }
  if (current.length >= max) return { selection: current, rejectedFull: true };
  current.push(id);
  return { selection: current, rejectedFull: false };
}

function traitMapOf(comp: Comp | null | undefined): Map<string, Trait> {
  const map = new Map<string, Trait>();
  const rawTraits: unknown = comp && typeof comp === 'object' ? comp.traits : undefined;
  const list: unknown[] = Array.isArray(rawTraits) ? rawTraits : [];
  for (const rawTrait of list) {
    if (!isTraitLike(rawTrait)) continue;
    const key = compareTraitKey(rawTrait);
    if (key && !map.has(key)) map.set(key, rawTrait);
  }
  return map;
}

function unitSetOf(comp: Comp | null | undefined): Set<string> {
  const set = new Set<string>();
  const rawUnits: unknown = comp && typeof comp === 'object' ? comp.units : undefined;
  const list: unknown[] = Array.isArray(rawUnits) ? rawUnits : [];
  for (const rawUnit of list) {
    if (!isUnitLike(rawUnit)) continue;
    const key = compareUnitKey(rawUnit);
    if (key) set.add(key);
  }
  return set;
}

/**
 * 构建对比表模型（对齐旧 compareTableHtml 的羁绊差异与共同主力计算）：
 * - 共同羁绊：所有已选阵容都有的羁绊；计数全相同时 countText 省略（沿用 trait.count），不同则 "a/b"
 * - 独有羁绊：该阵容有、其他已选阵容都没有的羁绊
 * - 部分共有：被 ≥2 个且 < 全部已选阵容拥有的羁绊（3 个对比时出现 2/3 共有）
 * - 共同主力：所有已选阵容都有的棋子 key（仅 ≥2 个对比时计算）
 */
export function buildCompareModel(comps: readonly Comp[] | null | undefined): CompareModel {
  const list: (Comp | null | undefined)[] = Array.isArray(comps) ? comps : [];
  const n = list.length;
  const traitMaps = list.map((comp) => traitMapOf(comp));
  const traitSets = traitMaps.map((map) => new Set(map.keys()));

  const common: CommonTrait[] = [];
  if (n > 0) {
    for (const key of traitSets[0]) {
      if (!traitSets.every((set) => set.has(key))) continue;
      const traits = traitMaps.map((map) => map.get(key));
      const counts = traits.map((trait) => asNumber(trait ? trait.count : 0, 0));
      const same = counts.every((count) => count === counts[0]);
      const first = traits[0];
      if (first) {
        common.push({ trait: first, countText: same ? undefined : counts.join('/') });
      }
    }
  }

  const uniques: Trait[][] = list.map((_, i) => {
    const out: Trait[] = [];
    traitMaps[i].forEach((trait, key) => {
      const inOthers = traitSets.some((set, j) => j !== i && set.has(key));
      if (!inOthers) out.push(trait);
    });
    return out;
  });

  const partials: Trait[][] = list.map((_, i) => {
    const out: Trait[] = [];
    traitMaps[i].forEach((trait, key) => {
      let inCount = 0;
      for (const set of traitSets) {
        if (set.has(key)) inCount += 1;
      }
      if (inCount >= 2 && inCount < n) out.push(trait);
    });
    return out;
  });

  const unitSets = list.map((comp) => unitSetOf(comp));
  const sharedHeroes = new Set<string>();
  if (n >= 2) {
    for (const key of unitSets[0]) {
      if (unitSets.every((set) => set.has(key))) sharedHeroes.add(key);
    }
  }

  return { common, uniques, partials, sharedHeroes };
}

/** 对比表统计行（顺序与旧 compareTableHtml 数值行一致；Tier 行由表头单独用 TierBadge 渲染）。 */
export function compareStatRows(comp: Partial<Comp> | null | undefined): CompareStatRow[] {
  const c: Partial<Comp> = comp && typeof comp === 'object' ? comp : {};
  const stats = c.stats && typeof c.stats === 'object' ? c.stats : undefined;
  const levelRaw: unknown = c.level;
  return [
    { label: '平均名次', value: fixed(stats ? stats.avgPlacement : undefined, 2) },
    { label: '前四率', value: pct(stats ? stats.top4Rate : undefined) },
    { label: '吃鸡率', value: pct(stats ? stats.winRate : undefined) },
    { label: '选取率', value: pct(stats ? stats.pickRate : undefined) },
    { label: '场次', value: int(stats ? stats.count : undefined) },
    { label: '费用', value: String(Math.round(asNumber(c.cost, 0))) },
    { label: '等级', value: levelRaw === null || levelRaw === undefined || levelRaw === '' ? '—' : String(levelRaw) },
    { label: '类型', value: c.isReroll ? '重抽' : '运营' },
  ];
}
