import { describe, expect, it } from 'vitest';
import { compareFit, fitCompsForChampion } from './fitComps';

function comp(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'c',
    name: 'C',
    tier: 'S',
    rank: 1,
    stats: { score: 1, count: 100 },
    units: [],
    flexUnits: [],
    ...overrides,
  };
}

function entry(c: Record<string, unknown>): { comp: Record<string, unknown>; hits: [] } {
  return { comp: c, hits: [] };
}

function idOf(item: unknown): unknown {
  return (item as { comp: { id: string } }).comp.id;
}

describe('compareFit 排序比较器', () => {
  it('Tier 优先：S→A→B→C→D→未分级', () => {
    expect(compareFit(entry(comp({ tier: 'S', rank: 9 })), entry(comp({ tier: 'A', rank: 1 })))).toBeLessThan(0);
    expect(compareFit(entry(comp({ tier: 'A' })), entry(comp({ tier: 'D' })))).toBeLessThan(0);
    expect(compareFit(entry(comp({ tier: 'A' })), entry(comp({ tier: 'X' })))).toBeLessThan(0);
    expect(compareFit(entry(comp({ tier: 'X' })), entry(comp({ tier: 'S' })))).toBeGreaterThan(0);
    expect(compareFit(entry(comp({ tier: 's' })), entry(comp({ tier: 'A' })))).toBeLessThan(0);
  });

  it('同 Tier 按 rank 升序，缺失/非法按 9999', () => {
    expect(compareFit(entry(comp({ rank: 1 })), entry(comp({ rank: 2 })))).toBeLessThan(0);
    expect(compareFit(entry(comp({ rank: '2' })), entry(comp({ rank: 10 })))).toBeLessThan(0);
    expect(compareFit(entry(comp({ rank: 100 })), entry(comp({ rank: null })))).toBeLessThan(0);
    expect(compareFit(entry(comp({ rank: 100 })), entry(comp({ rank: '' })))).toBeLessThan(0);
    expect(compareFit(entry(comp({ rank: 'abc' })), entry(comp({ rank: '' })))).toBe(0);
    expect(compareFit(entry(comp({ rank: undefined })), entry(comp({ rank: 'x' })))).toBe(0);
  });

  it('同 Tier 同 rank 按 score 降序，再按 count 降序', () => {
    const hiScore = entry(comp({ rank: 1, stats: { score: 9, count: 1 } }));
    const loScore = entry(comp({ rank: 1, stats: { score: 5, count: 100 } }));
    expect(compareFit(hiScore, loScore)).toBeLessThan(0);
    const hiCount = entry(comp({ rank: 1, stats: { score: 5, count: 200 } }));
    const loCount = entry(comp({ rank: 1, stats: { score: 5, count: 100 } }));
    expect(compareFit(hiCount, loCount)).toBeLessThan(0);
    expect(compareFit(entry(comp()), entry(comp()))).toBe(0);
  });

  it('缺 stats / 非对象入参容错', () => {
    const noStats = entry(comp({ stats: null }));
    const scored = entry(comp({ stats: { score: 1, count: 1 } }));
    expect(compareFit(scored, noStats)).toBeLessThan(0);
    expect(compareFit(noStats, scored)).toBeGreaterThan(0);
    expect(compareFit(null, undefined)).toBe(0);
    expect(() => compareFit({}, { comp: 'bad' })).not.toThrow();
    expect(compareFit({}, {})).toBe(0);
  });
});

describe('fitCompsForChampion 适配阵容反查', () => {
  const ahri = { key: 'A', name: '阿狸', isCore: true };
  const garen = { key: 'G', name: '盖伦', isCore: false };
  const lux = { key: 'L', name: '拉克丝', isCore: false };
  const c1 = comp({ id: 'c1', tier: 'B', rank: 1, stats: { score: 5, count: 10 }, units: [garen, ahri], flexUnits: [ahri, lux] });
  const c2 = comp({ id: 'c2', tier: 'S', rank: 2, stats: { score: 1, count: 10 }, units: [ahri] });
  const c3 = comp({ id: 'c3', tier: 'A', rank: 1, stats: { score: 1, count: 10 }, flexUnits: [ahri] });
  const c4 = comp({ id: 'c4', tier: 'S', rank: 1, stats: { score: 5, count: 20 }, units: [lux] });
  const list: (Record<string, unknown> | null)[] = [c1, c2, c3, c4, null];

  it('匹配 units + flexUnits 并按 Tier→rank→score/count 排序', () => {
    const result = fitCompsForChampion(list, 'A');
    expect(result.map(idOf)).toEqual(['c2', 'c3', 'c1']);
    expect(result[0].comp).toBe(c2);
    expect(result[1].comp).toBe(c3);
    expect(result[2].comp).toBe(c1);
  });

  it('hits 记录主力/灵活位与原始单位，主力在前、灵活位在后，重复命中保留', () => {
    const result = fitCompsForChampion(list, 'A');
    const c1Entry = result[2];
    expect(c1Entry.hits).toHaveLength(2);
    expect(c1Entry.hits[0].unit).toBe(ahri);
    expect(c1Entry.hits[0].isFlex).toBe(false);
    expect(c1Entry.hits[0].unit.isCore).toBe(true);
    expect(c1Entry.hits[1].unit).toBe(ahri);
    expect(c1Entry.hits[1].isFlex).toBe(true);

    const c2Entry = result[0];
    expect(c2Entry.hits).toHaveLength(1);
    expect(c2Entry.hits[0].isFlex).toBe(false);
    const c3Entry = result[1];
    expect(c3Entry.hits).toHaveLength(1);
    expect(c3Entry.hits[0].isFlex).toBe(true);
  });

  it('未命中 / 空 key / 非数组输入返回 [] 且不修改入参数组', () => {
    expect(fitCompsForChampion(list, 'ZZZ')).toEqual([]);
    expect(fitCompsForChampion(list, '')).toEqual([]);
    expect(fitCompsForChampion(list, null)).toEqual([]);
    expect(fitCompsForChampion(list, undefined)).toEqual([]);
    expect(fitCompsForChampion(null, 'A')).toEqual([]);
    expect(fitCompsForChampion(undefined, 'A')).toEqual([]);
    expect(fitCompsForChampion([], 'A')).toEqual([]);
    expect(list.map((c) => c?.id ?? null)).toEqual(['c1', 'c2', 'c3', 'c4', null]);
  });

  it('完整并列时保持源顺序；脏数据（非对象 / 非数组字段）不崩溃', () => {
    const first = comp({ id: 'first', tier: 'S', rank: 1, stats: { score: 1, count: 1 }, units: [ahri] });
    const second = comp({ id: 'second', tier: 'S', rank: 1, stats: { score: 1, count: 1 }, units: [ahri] });
    expect(fitCompsForChampion([first, second], 'A').map(idOf)).toEqual(['first', 'second']);

    const dirty: unknown[] = [null, undefined, 'x', 42, { id: 'bad', units: 'nope', flexUnits: null }, c2];
    const result = fitCompsForChampion(dirty, 'A');
    expect(result.map(idOf)).toEqual(['c2']);
    // 无 units/flexUnits 字段的 comp 容错
    expect(fitCompsForChampion([{ id: 'empty' }], 'A')).toEqual([]);
  });
});
