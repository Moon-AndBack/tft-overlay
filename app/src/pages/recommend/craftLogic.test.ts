import { describe, expect, it } from 'vitest';
import type { CacheInfo, Comp, Item, ItemRef, SimpleMeta, Unit } from '../../types';
import {
  MAX_CRAFT_COUNT,
  activeCraftComponents,
  buildAdaptations,
  buildCompIndex,
  canCraftFromCounts,
  countOf,
  craftableFromCounts,
  craftAdviceText,
  decrementCraftCount,
  finishedItemsOf,
  incrementCraftCount,
  indexItemUsages,
  itemNeedCounts,
  normalizeItemsGuide,
  pruneCraftCounts,
  removeCraftCount,
  totalCraftCount,
} from './craftLogic';

const SWORD: Item = {
  key: 'SWORD',
  name: '暴风大剑',
  imageUrl: 'https://img.test/sword.png',
  description: '',
  category: 'component',
  components: [],
  isUncraftable: false,
};
const BOW: Item = {
  key: 'BOW',
  name: '反曲之弓',
  imageUrl: 'https://img.test/bow.png',
  description: '',
  category: 'component',
  components: [],
  isUncraftable: false,
};
const ARMOR: Item = {
  key: 'ARMOR',
  name: '锁子甲',
  imageUrl: '',
  description: '',
  category: 'component',
  components: [],
  isUncraftable: false,
};
const REF_SWORD: ItemRef = { key: 'SWORD', name: '暴风大剑', imageUrl: 'https://img.test/sword.png' };
const REF_BOW: ItemRef = { key: 'BOW', name: '反曲之弓', imageUrl: 'https://img.test/bow.png' };
const IE: Item = {
  key: 'IE',
  name: '无尽之刃',
  imageUrl: 'https://img.test/ie.png',
  description: '',
  category: 'core',
  components: [REF_SWORD, REF_SWORD],
  isUncraftable: false,
};
const GUIN: Item = {
  key: 'GUIN',
  name: '鬼索的狂暴之刃',
  imageUrl: 'https://img.test/guin.png',
  description: '',
  category: 'core',
  components: [REF_SWORD, REF_BOW],
  isUncraftable: false,
};
const UNKNOWN_REF_ITEM: Item = {
  key: 'BROKEN',
  name: '坏配方',
  imageUrl: '',
  description: '',
  category: 'core',
  components: [REF_SWORD, { key: 'UNKNOWN', name: '未知', imageUrl: '' }],
  isUncraftable: false,
};
const UNCRAFTABLE: Item = {
  key: 'UNCRAFT',
  name: '不可合成',
  imageUrl: '',
  description: '',
  category: 'core',
  components: [REF_SWORD, REF_BOW],
  isUncraftable: true,
};

const META: SimpleMeta = { patch: '19.2', version: '19.2', updatedAt: null };
const CACHE: CacheInfo = { fromCache: false, cachedAt: null };

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    key: 'U1',
    name: '测试英雄',
    imageUrl: 'https://img.test/u1.png',
    cost: 3,
    items: [],
    star: 2,
    role: 'carry',
    isCore: false,
    priority: null,
    unlock: [],
    ...overrides,
  };
}

function makeComp(overrides: Partial<Comp> = {}): Comp {
  return {
    id: 'C1',
    name: '测试阵容',
    tier: 'A',
    rank: 1,
    stats: {
      avgPlacement: 4.1,
      winRate: 0.12,
      top2Rate: 0.25,
      top4Rate: 0.5,
      pickRate: 0.08,
      count: 1000,
      score: 8,
    },
    cost: 20,
    level: 9,
    isReroll: false,
    difficulty: 2,
    teamCode: '',
    units: [],
    flexUnits: [],
    traits: [],
    requirementBadges: [],
    ...overrides,
  };
}

describe('craft counts', () => {
  it('支持加/减/移除/清空与上限 9', () => {
    let counts = {};
    for (let i = 0; i < MAX_CRAFT_COUNT; i += 1) {
      const res = incrementCraftCount(counts, 'SWORD');
      expect(res.changed).toBe(true);
      expect(res.hitLimit).toBe(false);
      counts = res.counts;
    }
    expect(countOf(counts, 'SWORD')).toBe(9);
    expect(totalCraftCount(counts)).toBe(9);

    const limited = incrementCraftCount(counts, 'SWORD');
    expect(limited.hitLimit).toBe(true);
    expect(limited.changed).toBe(false);
    expect(limited.counts).toBe(counts);

    expect(incrementCraftCount(counts, '')).toMatchObject({ changed: false, hitLimit: false });
    expect(totalCraftCount({ SWORD: 2, BOW: '3', BAD: -5, ZERO: 0 })).toBe(5);
    expect(countOf({ SWORD: 0 }, 'SWORD')).toBe(0);
    expect(countOf(null, 'SWORD')).toBe(0);
  });

  it('递减：数量 1 时移除 key，>1 递减，非法 key 不改变引用', () => {
    const counts = { SWORD: 2, BOW: 1 };
    const dec1 = decrementCraftCount(counts, 'SWORD');
    expect(dec1).toEqual({ SWORD: 1, BOW: 1 });
    const dec2 = decrementCraftCount(dec1, 'SWORD');
    expect(dec2).toEqual({ BOW: 1 });
    expect('SWORD' in dec2).toBe(false);
    expect(decrementCraftCount(dec2, 'NOT_EXIST')).toBe(dec2);
    expect(decrementCraftCount(dec2, '')).toBe(dec2);
  });

  it('移除 / 裁剪非法散件 key / 叠加汇总', () => {
    const counts = { SWORD: 2, BOW: 1, ARMOR: 4 };
    expect(removeCraftCount(counts, 'BOW')).toEqual({ SWORD: 2, ARMOR: 4 });
    expect(removeCraftCount(counts, 'NONE')).toBe(counts);

    const pruned = pruneCraftCounts(counts, new Set(['SWORD', 'ARMOR']));
    expect(pruned).toEqual({ SWORD: 2, ARMOR: 4 });
    expect(pruneCraftCounts(pruned, new Set(['SWORD', 'ARMOR', 'BOW']))).toBe(pruned);

    const active = activeCraftComponents([SWORD, BOW, ARMOR, null], { ARMOR: 3, SWORD: 1, GONE: 9 });
    expect(active.map((x) => [x.comp.key, x.count])).toEqual([
      ['SWORD', 1],
      ['ARMOR', 3],
    ]);
  });
});

describe('items guide & craftable recipes', () => {
  const guide = {
    items: [SWORD, BOW, ARMOR, IE, GUIN, UNKNOWN_REF_ITEM, UNCRAFTABLE, { ...IE }],
    components: [SWORD, SWORD, BOW, { key: '' }, null],
    meta: META,
    cache: CACHE,
  };

  it('归一化图鉴：components 去重、finished 只保留配方可解析的成装并去重', () => {
    const norm = normalizeItemsGuide(guide);
    expect(norm.components.map((c) => c.key)).toEqual(['SWORD', 'BOW']);
    expect(norm.compIndex.size).toBe(2);
    expect(norm.finished.map((it) => it.key)).toEqual(['IE', 'GUIN']);
    expect(norm.items).toHaveLength(8);
  });

  it('components 缺失/为空时从 items 的 component 分类回退', () => {
    const norm = normalizeItemsGuide({ items: [SWORD, BOW, IE], components: [], meta: META, cache: CACHE });
    expect(norm.components.map((c) => c.key)).toEqual(['SWORD', 'BOW']);
    expect(norm.finished.map((it) => it.key)).toEqual(['IE']);
  });

  it('可合成判定：双同散件需 2 件；不同散件各 1 件；未选任何散件返回空', () => {
    const compIndex = buildCompIndex([SWORD, BOW, ARMOR]);
    const finished = finishedItemsOf([SWORD, IE, GUIN, UNKNOWN_REF_ITEM, UNCRAFTABLE], compIndex);
    expect(finished.map((it) => it.key)).toEqual(['IE', 'GUIN']);
    expect(itemNeedCounts(IE)).toEqual({ SWORD: 2 });
    expect(itemNeedCounts(GUIN)).toEqual({ SWORD: 1, BOW: 1 });

    expect(craftableFromCounts(finished, {})).toEqual([]);
    expect(craftableFromCounts(finished, { SWORD: 0 })).toEqual([]);
    expect(craftableFromCounts(finished, { SWORD: 1 })).toEqual([]);
    expect(craftableFromCounts(finished, { SWORD: 1, BOW: 1 }).map((i) => i.key)).toEqual(['GUIN']);
    expect(craftableFromCounts(finished, { SWORD: 2, BOW: 1 }).map((i) => i.key)).toEqual(['IE', 'GUIN']);
    expect(canCraftFromCounts(IE, { SWORD: 1 })).toBe(false);
    expect(canCraftFromCounts(IE, { SWORD: 2 })).toBe(true);
    expect(canCraftFromCounts(UNCRAFTABLE, { SWORD: 2, BOW: 2 })).toBe(false);
    expect(canCraftFromCounts(null, { SWORD: 2 })).toBe(false);
  });

  it('脏数据容错：非数组/空对象/非对象条目', () => {
    expect(normalizeItemsGuide(null)).toEqual({
      items: [],
      components: [],
      compIndex: new Map(),
      finished: [],
    });
    expect(normalizeItemsGuide({ items: [null, 'x', SWORD], components: 'bad' }).components.map((c) => c.key)).toEqual([
      'SWORD',
    ]);
    expect(finishedItemsOf([null, IE, 'bad'], buildCompIndex([SWORD]))).toEqual([IE]);
  });
});

describe('item usages & adaptations', () => {
  const uCore = makeUnit({ key: 'U1', name: '阿狸', isCore: true, items: [REF_SWORD] });
  const uMain = makeUnit({ key: 'U2', name: '盖伦', isCore: false, items: [REF_SWORD, REF_SWORD] });
  const uFlex = makeUnit({ key: 'U3', name: '拉克丝', isCore: false, items: [REF_SWORD] });
  const s1 = makeComp({ id: 'S1', name: 'S 级一', tier: 'S', rank: 2, units: [uMain, uCore], stats: { ...makeComp().stats, score: 8 } });
  const s2 = makeComp({
    id: 'S2',
    name: 'S 级二',
    tier: 'S',
    rank: 1,
    units: [],
    flexUnits: [uFlex],
    stats: { ...makeComp().stats, score: 5 },
  });
  const s3 = makeComp({
    id: 'S3',
    name: 'S 级三',
    tier: 'S',
    rank: 1,
    units: [makeUnit({ key: 'U4', name: '伊泽瑞尔', isCore: true, items: [REF_SWORD] })],
    stats: { ...makeComp().stats, score: 9 },
  });
  const a1 = makeComp({ id: 'A1', name: 'A 级', tier: 'A', rank: 1, units: [makeUnit({ key: 'U5', items: [REF_SWORD, REF_SWORD, REF_SWORD, REF_SWORD] })] });
  const noTier = makeComp({ id: '', name: '未分级', tier: '??', rank: 5, units: [makeUnit({ key: 'U6', items: [REF_SWORD] })] });

  it('indexItemUsages 同时收录 units 与 flexUnits 的装备引用', () => {
    const index = indexItemUsages([s1, s2, null, { id: 'bad' }]);
    expect(index.get('SWORD')).toHaveLength(4);
    expect(index.get('SWORD')?.filter((m) => m.isFlex)).toHaveLength(1);
    expect(indexItemUsages('bad').size).toBe(0);
  });

  it('buildAdaptations：按 Tier → uses 降序 → rank 升序 → score 降序聚合排序', () => {
    const adapt = buildAdaptations('SWORD', indexItemUsages([s1, s2, s3, a1, noTier]));
    expect(adapt.itemKey).toBe('SWORD');
    expect(adapt.totalUses).toBe(10);
    expect(adapt.entries.map((e) => [e.comp.id, e.uses])).toEqual([
      ['S1', 3],
      ['S3', 1],
      ['S2', 1],
      ['A1', 4],
      ['', 1],
    ]);
    const s1Entry = adapt.entries[0];
    expect(s1Entry.units.map((u) => [u.unit.key, u.isFlex, u.count])).toEqual([
      ['U1', false, 1],
      ['U2', false, 2],
    ]);
    const s2Entry = adapt.entries[2];
    expect(s2Entry.units.map((u) => [u.unit.key, u.isFlex])).toEqual([['U3', true]]);
    expect(adapt.entries[4].comp.name).toBe('未分级');
  });

  it('同阵容同单位在主力和灵活位重复出现时按 key 去重并保留非灵活', () => {
    const sameKey = makeUnit({ key: 'DUP', name: '重复', items: [REF_SWORD] });
    const comp = makeComp({
      id: 'DUP_C',
      units: [sameKey],
      flexUnits: [makeUnit({ key: 'DUP', name: '重复', isCore: true, items: [REF_SWORD] })],
    });
    const adapt = buildAdaptations('SWORD', indexItemUsages([comp]));
    expect(adapt.entries).toHaveLength(1);
    expect(adapt.entries[0].uses).toBe(2);
    expect(adapt.entries[0].units).toHaveLength(1);
    expect(adapt.entries[0].units[0]).toMatchObject({ isFlex: false, count: 2 });
  });

  it('无 id 阵容每次使用按匿名条目分组；灵活位先出现时由后续主力升级 isFlex=false', () => {
    const anon1 = makeComp({ id: '', name: '匿名', units: [makeUnit({ key: 'X', items: [REF_SWORD] })] });
    const anon2 = makeComp({ id: '', name: '匿名2', units: [makeUnit({ key: 'Y', items: [REF_SWORD] })] });
    const adapt = buildAdaptations('SWORD', indexItemUsages([anon1, anon2]));
    expect(adapt.entries).toHaveLength(2);
    expect(adapt.entries.every((e) => e.comp.name.startsWith('匿名'))).toBe(true);

    const named = makeComp({ id: 'MANUAL', name: '手动阵容' });
    const flexUnit = makeUnit({ key: 'F', name: '灵活', items: [REF_SWORD] });
    const mainUnit = makeUnit({ key: 'F', name: '灵活', isCore: true, items: [REF_SWORD] });
    const manual = new Map([
      [
        'SWORD',
        [
          { comp: named, unit: flexUnit, isFlex: true },
          { comp: named, unit: mainUnit, isFlex: false },
        ],
      ],
    ]);
    const upgraded = buildAdaptations('SWORD', manual);
    expect(upgraded.entries[0].uses).toBe(2);
    expect(upgraded.entries[0].units).toHaveLength(1);
    expect(upgraded.entries[0].units[0]).toMatchObject({ isFlex: false, count: 2 });
    expect(upgraded.entries[0].units[0].unit).toBe(mainUnit);
  });

  it('缺失/非法输入容错', () => {
    expect(buildAdaptations('', null)).toEqual({ itemKey: '', totalUses: 0, entries: [] });
    expect(buildAdaptations('NONE', indexItemUsages([s1]))).toEqual({
      itemKey: 'NONE',
      totalUses: 0,
      entries: [],
    });
    expect(buildAdaptations('SWORD', new Map())).toEqual({ itemKey: 'SWORD', totalUses: 0, entries: [] });
  });
});

describe('craftAdviceText', () => {
  it('取首个适配阵容与首个（非灵活优先/核心优先）单位生成文案', () => {
    const comp = makeComp({ name: '阿狸法师', tier: 's' });
    const unit = makeUnit({ name: '阿狸', isCore: true });
    const adapt = {
      entries: [
        {
          comp,
          uses: 2,
          units: [
            { unit, isFlex: false, count: 1 },
            { unit: makeUnit({ name: '盖伦', isCore: false }), isFlex: false, count: 1 },
          ],
        },
      ],
    };
    expect(craftAdviceText({ name: '无尽之刃' }, adapt)).toBe(
      '推荐做「无尽之刃」（适配 S 级阵容「阿狸法师」的核心 阿狸）',
    );
  });

  it('主力 / 灵活位 / 未分级 / 缺字段回退', () => {
    expect(
      craftAdviceText(
        { name: '鬼索' },
        { entries: [{ comp: makeComp({ name: '主C阵', tier: 'A' }), uses: 1, units: [{ unit: makeUnit({ name: '盖伦', isCore: false }), isFlex: false, count: 1 }] }] },
      ),
    ).toBe('推荐做「鬼索」（适配 A 级阵容「主C阵」的主力 盖伦）');

    expect(
      craftAdviceText(
        { name: '鬼索' },
        { entries: [{ comp: makeComp({ name: '灵活阵', tier: 'B' }), uses: 1, units: [{ unit: makeUnit({ name: '拉克丝', isCore: true }), isFlex: true, count: 1 }] }] },
      ),
    ).toBe('推荐做「鬼索」（适配 B 级阵容「灵活阵」的灵活位 拉克丝）');

    const dirtyAdapt = {
      entries: [
        {
          comp: makeComp({ name: '', tier: '??', rank: 0 }),
          uses: 1,
          units: [{ unit: makeUnit({ name: '', isCore: false }), isFlex: false, count: 1 }],
        },
      ],
    };
    expect(craftAdviceText({}, dirtyAdapt)).toBe('推荐做「该装备」（适配 未分级阵容「未命名阵容」的主力 未知英雄）');
  });

  it('无适配数据时返回通用备选提示', () => {
    expect(craftAdviceText({ name: '无尽之刃' }, { entries: [] })).toBe(
      '推荐做「无尽之刃」：暂无阵容数据使用该装备，可作通用备选。',
    );
    expect(craftAdviceText({ name: '无尽之刃' }, null)).toBe(
      '推荐做「无尽之刃」：暂无阵容数据使用该装备，可作通用备选。',
    );
    expect(craftAdviceText(null, undefined)).toBe('推荐做「该装备」：暂无阵容数据使用该装备，可作通用备选。');
  });
});
