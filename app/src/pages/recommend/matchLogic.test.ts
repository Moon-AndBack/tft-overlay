import { describe, expect, it } from 'vitest';
import type { Comp, Unit } from '../../types';
import {
  COST_FILTER_MAX,
  COST_FILTER_PLUS,
  MATCH_TOP_N,
  buildRoster,
  countHiddenSelected,
  filterChampionsByCost,
  matchComps,
  normalizeCostFilter,
  rosterHitCount,
  toggleCostFilter,
  topMatchComps,
  unitWeight,
  weightText,
} from './matchLogic';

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

describe('unitWeight & roster 去重', () => {
  it('权重：核心主力 2、其他主力 1、灵活位 0.5（灵活位即使 isCore 也只按 0.5）', () => {
    expect(unitWeight(makeUnit({ isCore: true }), false)).toBe(2);
    expect(unitWeight(makeUnit({ isCore: false }), false)).toBe(1);
    expect(unitWeight(makeUnit({ isCore: true }), true)).toBe(0.5);
    expect(unitWeight(null, false)).toBe(1);
    expect(unitWeight(null, true)).toBe(0.5);
  });

  it('buildRoster 按 key（缺失回退 name）去重，主力在前、灵活位在后，重复 key 首次优先', () => {
    const core = makeUnit({ key: 'A', name: '阿狸', isCore: true });
    const main = makeUnit({ key: 'B', name: '盖伦' });
    const flex = makeUnit({ key: 'C', name: '拉克丝' });
    const dupFlex = makeUnit({ key: 'A', name: '阿狸-flex', isCore: true });
    const noKey = makeUnit({ key: '', name: '无名英雄' });
    const comp = makeComp({ units: [core, main, noKey], flexUnits: [flex, dupFlex, noKey] });

    const roster = buildRoster(comp, new Set(['A', 'C']));
    expect(roster.map((r) => r.key)).toEqual(['A', 'B', '无名英雄', 'C']);
    expect(roster[0]).toMatchObject({ key: 'A', isFlex: false, weight: 2, hit: true, core: true });
    expect(roster[1]).toMatchObject({ key: 'B', weight: 1, hit: false, core: false });
    expect(roster[2]).toMatchObject({ key: '无名英雄', weight: 1, hit: false });
    expect(roster[3]).toMatchObject({ key: 'C', isFlex: true, weight: 0.5, hit: true, core: false });
    expect(roster).toHaveLength(4);
    expect(rosterHitCount(roster)).toBe(2);
  });

  it('缺席 key 也留在 roster 并标记 hit=false；灵活位中的核心不计核心命中', () => {
    const comp = makeComp({
      units: [makeUnit({ key: 'A', isCore: true })],
      flexUnits: [makeUnit({ key: 'F', isCore: true })],
    });
    const roster = buildRoster(comp, new Set(['F']));
    expect(roster.find((r) => r.key === 'A')).toMatchObject({ hit: false, weight: 2, core: true });
    expect(roster.find((r) => r.key === 'F')).toMatchObject({ hit: true, weight: 0.5, core: false });
    expect(buildRoster(null, new Set(['A']))).toEqual([]);
  });
});

describe('matchComps 匹配度与排序', () => {
  it('未选英雄返回空；只保留至少命中 1 个单位的阵容', () => {
    const a = makeComp({ id: 'A', units: [makeUnit({ key: 'U1', isCore: true })] });
    const b = makeComp({ id: 'B', units: [makeUnit({ key: 'U2' })] });
    expect(matchComps([a, b], [])).toEqual([]);
    expect(matchComps([a, b], ['  ', ''])).toEqual([]);
    const res = matchComps([a, b], ['U1']);
    expect(res).toHaveLength(1);
    expect(res[0].comp.id).toBe('A');
    expect(res[0]).toMatchObject({
      ratio: 1,
      matchedWeight: 2,
      totalWeight: 2,
      coreMatched: 1,
      coreTotal: 1,
    });
  });

  it('ratio = 命中权重 / 总权重；核心命中/总数只统计非灵活且 isCore 单位', () => {
    const comp = makeComp({
      id: 'MIX',
      units: [
        makeUnit({ key: 'CORE', isCore: true }),
        makeUnit({ key: 'MAIN' }),
        makeUnit({ key: 'MISS' }),
      ],
      flexUnits: [makeUnit({ key: 'FLEX', isCore: true })],
    });
    const res = matchComps([comp], ['CORE', 'FLEX']);
    expect(res).toHaveLength(1);
    // total = 2 + 1 + 1 + 0.5 = 4.5, matched = 2 + 0.5 = 2.5
    expect(res[0].ratio).toBeCloseTo(2.5 / 4.5, 10);
    expect(res[0].matchedWeight).toBe(2.5);
    expect(res[0].totalWeight).toBe(4.5);
    expect(res[0].coreMatched).toBe(1);
    expect(res[0].coreTotal).toBe(1);
  });

  it('排序：ratio 降序 → 命中权重降序（命中权重优先于 Tier）', () => {
    const big = makeComp({
      id: 'BIG',
      tier: 'C',
      units: [makeUnit({ key: 'K1', isCore: true }), makeUnit({ key: 'K2', isCore: true })],
    });
    const small = makeComp({
      id: 'SMALL',
      tier: 'S',
      units: [makeUnit({ key: 'K1', isCore: true })],
    });
    const half = makeComp({
      id: 'HALF',
      tier: 'S',
      rank: 1,
      units: [makeUnit({ key: 'K1', isCore: true }), makeUnit({ key: 'K3' })],
    });
    const res = matchComps([half, small, big], ['K1', 'K2']);
    expect(res.map((r) => r.comp.id)).toEqual(['BIG', 'SMALL', 'HALF']);
    expect(res[0]).toMatchObject({ ratio: 1, matchedWeight: 4, totalWeight: 4 });
    expect(res[1]).toMatchObject({ ratio: 1, matchedWeight: 2, totalWeight: 2 });
    expect(res[2].ratio).toBeCloseTo(2 / 3, 10);
    expect(res[2].matchedWeight).toBe(2);
  });

  it('排序同 ratio/命中权重时：Tier → rank 升序 → score 降序，全同保持输入顺序', () => {
    const base = (id: string): Comp =>
      makeComp({ id, tier: 'S', rank: 1, units: [makeUnit({ key: 'K', isCore: false })] });
    const cD = { ...base('D'), tier: 'D', stats: { ...makeComp().stats, score: 100 } };
    const cA = { ...base('A'), tier: 'A', stats: { ...makeComp().stats, score: 100 } };
    const cS9 = { ...base('S9'), tier: 'S', rank: 9, stats: { ...makeComp().stats, score: 100 } };
    const cS1low = { ...base('S1_LOW'), tier: 'S', rank: 1, stats: { ...makeComp().stats, score: 5 } };
    const cS1a = { ...base('S1_A'), tier: 'S', rank: 1, stats: { ...makeComp().stats, score: 9 } };
    const cS1b = { ...base('S1_B'), tier: 'S', rank: 1, stats: { ...makeComp().stats, score: 9 } };
    const res = matchComps([cD, cA, cS1b, cS9, cS1low, cS1a], ['K']);
    expect(res.map((r) => r.comp.id)).toEqual(['S1_B', 'S1_A', 'S1_LOW', 'S9', 'A', 'D']);
  });

  it('topMatchComps 默认取 Top 10，可自定义 limit；非法 limit 回退 10', () => {
    const comps = Array.from({ length: 15 }, (_, i) =>
      makeComp({
        id: `C${i}`,
        rank: i + 1,
        units: [makeUnit({ key: 'ACE', isCore: true }), makeUnit({ key: `X${i}` })],
      }),
    );
    const top = topMatchComps(comps, ['ACE']);
    expect(top).toHaveLength(MATCH_TOP_N);
    expect(top.map((r) => r.comp.id)).toEqual(['C0', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9']);
    expect(topMatchComps(comps, ['ACE'], 3).map((r) => r.comp.id)).toEqual(['C0', 'C1', 'C2']);
    expect(topMatchComps(comps, ['ACE'], 0)).toHaveLength(10);
  });

  it('脏数据容错：非数组 / 空阵容 / 非对象条目被忽略', () => {
    expect(matchComps(null, ['A'])).toEqual([]);
    expect(matchComps('bad', ['A'])).toEqual([]);
    expect(matchComps([null, 'x', { id: 'EMPTY' }], ['A'])).toEqual([]);
    expect(matchComps([makeComp({ units: [], flexUnits: [] })], ['A'])).toEqual([]);
  });
});

describe('费用筛选（normalizeCostFilter / toggleCostFilter / filterChampionsByCost / countHiddenSelected）', () => {
  const champs = [
    makeUnit({ key: 'A', cost: 1 }),
    makeUnit({ key: 'B', cost: 2 }),
    makeUnit({ key: 'C', cost: 3 }),
    makeUnit({ key: 'D', cost: 7 }),
    makeUnit({ key: 'E', cost: 0 }),
  ];

  it('normalizeCostFilter：去非法/越界、去重、升序，接受 1–5 与「5费+」token', () => {
    expect(normalizeCostFilter([3, '1', 3, 0, 6, -1, 'x', null, 2.4])).toEqual([1, 2, 3, 6]);
    expect(normalizeCostFilter(['5+', '5plus', '5P', 5, 7])).toEqual([5, 6]);
    expect(normalizeCostFilter([])).toEqual([]);
    expect(normalizeCostFilter(null)).toEqual([]);
    expect(normalizeCostFilter('3')).toEqual([]);
    expect(COST_FILTER_MAX).toBe(5);
    expect(COST_FILTER_PLUS).toBeGreaterThan(COST_FILTER_MAX);
  });

  it("toggleCostFilter：'all' 清空；已选移除、未选追加并保持升序；'5+' 与 1–5 同等切换；非法 token 不变", () => {
    expect(toggleCostFilter([1, 3], 'all')).toEqual([]);
    expect(toggleCostFilter([], '2')).toEqual([2]);
    expect(toggleCostFilter([1, 3], 2)).toEqual([1, 2, 3]);
    expect(toggleCostFilter([1, 2, 3], '2')).toEqual([1, 3]);
    expect(toggleCostFilter([2], 'x')).toEqual([2]);
    expect(toggleCostFilter([2], 9)).toEqual([2]);
    expect(toggleCostFilter([2], null)).toEqual([2]);
    // 5费+：追加在 5 之后，再点取消；与其它费用互不影响
    expect(toggleCostFilter([], '5+')).toEqual([COST_FILTER_PLUS]);
    expect(toggleCostFilter([5], '5+')).toEqual([5, COST_FILTER_PLUS]);
    expect(toggleCostFilter([1, 5, COST_FILTER_PLUS], '5+')).toEqual([1, 5]);
    expect(toggleCostFilter([1, COST_FILTER_PLUS], '5')).toEqual([1, 5, COST_FILTER_PLUS]);
    expect(toggleCostFilter([1, 5, COST_FILTER_PLUS], '5')).toEqual([1, COST_FILTER_PLUS]);
  });

  it('filterChampionsByCost：全部（空选）、单选、多选、空选与未知费用容错', () => {
    expect(filterChampionsByCost(champs, []).map((c) => c.key)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(filterChampionsByCost(champs, null).map((c) => c.key)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(filterChampionsByCost(champs, [2]).map((c) => c.key)).toEqual(['B']);
    expect(filterChampionsByCost(champs, [1, 3]).map((c) => c.key)).toEqual(['A', 'C']);
    // 未知/越界费用（0、7）不在 1–5 筛选中命中；5 费筛选不包含 7 费棱彩
    expect(filterChampionsByCost(champs, [5])).toEqual([]);
    // 越界 token（7）被归一化忽略 → 等同不过滤
    expect(filterChampionsByCost(champs, [7]).map((c) => c.key)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(filterChampionsByCost(null, [1])).toEqual([]);
    expect(filterChampionsByCost([null, 'x', makeUnit({ key: 'F', cost: undefined })] as unknown[], [1])).toEqual([]);
  });

  it('「5费+」只匹配 6 费及以上（不含 5 费），可与 1–5 费多选叠加', () => {
    const list = [
      makeUnit({ key: 'P1', cost: 1 }),
      makeUnit({ key: 'P5', cost: 5 }),
      makeUnit({ key: 'P6', cost: 6 }),
      makeUnit({ key: 'P7', cost: 7 }),
    ];
    expect(filterChampionsByCost(list, ['5+']).map((c) => c.key)).toEqual(['P6', 'P7']);
    expect(filterChampionsByCost(list, [COST_FILTER_PLUS]).map((c) => c.key)).toEqual(['P6', 'P7']);
    // 5 费仍走精确匹配，不被「5费+」包含
    expect(filterChampionsByCost(list, [5]).map((c) => c.key)).toEqual(['P5']);
    expect(filterChampionsByCost(list, [5, '5+']).map((c) => c.key)).toEqual(['P5', 'P6', 'P7']);
    expect(filterChampionsByCost(list, [1, '5+']).map((c) => c.key)).toEqual(['P1', 'P6', 'P7']);
    // 已选中不在筛选内：5 费在「5费+」下隐藏，6/7 费可见
    expect(countHiddenSelected(list, ['P5', 'P6', 'P7'], ['5+'])).toBe(1);
    expect(countHiddenSelected(list, ['P5', 'P6', 'P7'], [5])).toBe(2);
    expect(countHiddenSelected(list, ['P5', 'P6', 'P7'], [5, '5+'])).toBe(0);
  });

  it('countHiddenSelected：无筛选为 0；统计不在筛选内的已选；未知 key 不计、重复 key 只算一次', () => {
    expect(countHiddenSelected(champs, ['A', 'B'], [])).toBe(0);
    expect(countHiddenSelected(champs, ['A', 'B'], [1])).toBe(1);
    expect(countHiddenSelected(champs, ['A', 'B', 'A'], [1, 2])).toBe(0);
    expect(countHiddenSelected(champs, ['A', 'A', 'D'], [1])).toBe(1);
    expect(countHiddenSelected(champs, ['MISSING', 'A'], [1])).toBe(0);
    expect(countHiddenSelected(null, ['A'], [1])).toBe(0);
  });
});

describe('weightText', () => {
  it('整数原样，非整数保留 1 位小数', () => {
    expect(weightText(2)).toBe('2');
    expect(weightText(0.5)).toBe('0.5');
    expect(weightText(1.25)).toBe('1.3');
    expect(weightText('3')).toBe('3');
    expect(weightText(null)).toBe('0');
  });
});
