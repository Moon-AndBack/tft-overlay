import { describe, expect, it } from 'vitest';
import { compMatchesQuery, compStatTiles, findCompById, groupCompsByTier } from './compModel';

describe('compMatchesQuery 搜索匹配', () => {
  const comp = {
    name: 'Ahri Carry',
    units: [{ name: '阿狸' }, null, { name: '' }],
    flexUnits: [{ name: '盖伦' }],
    traits: [{ name: '法师' }, null],
    requirementBadges: [{ name: '爆梗重拳' }, null, { name: '' }],
  };

  it('匹配阵容名 / 英雄名 / 羁绊名 / 需求徽章名，大小写不敏感并 trim', () => {
    expect(compMatchesQuery(comp, 'ahri')).toBe(true);
    expect(compMatchesQuery(comp, ' CARRY ')).toBe(true);
    expect(compMatchesQuery(comp, '阿狸')).toBe(true);
    expect(compMatchesQuery(comp, '盖伦')).toBe(true);
    expect(compMatchesQuery(comp, '法师')).toBe(true);
    expect(compMatchesQuery(comp, '爆梗')).toBe(true);
    expect(compMatchesQuery(comp, '重拳')).toBe(true);
    expect(compMatchesQuery(comp, '不存在')).toBe(false);
    expect(compMatchesQuery(comp, '')).toBe(true);
    expect(compMatchesQuery(comp, '   ')).toBe(true);
  });

  it('非对象 comp 返回 false，字段间用换行分隔避免跨字段误命中', () => {
    expect(compMatchesQuery(null, '')).toBe(false);
    expect(compMatchesQuery(undefined, 'ahri')).toBe(false);
    expect(compMatchesQuery('str', '')).toBe(false);
    expect(compMatchesQuery([], 'x')).toBe(false);
    const sep = { name: 'ab', units: [{ name: 'cd' }] };
    expect(compMatchesQuery(sep, 'bc')).toBe(false);
    expect(compMatchesQuery(sep, 'ab')).toBe(true);
    expect(compMatchesQuery(sep, 'cd')).toBe(true);
  });

  it('缺字段 / 脏字段容错', () => {
    expect(compMatchesQuery({ name: '无名' }, '无名')).toBe(true);
    expect(compMatchesQuery({ units: 'bad', traits: null, flexUnits: 1 }, 'x')).toBe(false);
    // 旧快照无 requirementBadges / 非数组 / 脏元素均不崩溃
    expect(compMatchesQuery({ requirementBadges: 'bad', name: 'x' }, '爆梗')).toBe(false);
    expect(compMatchesQuery({ requirementBadges: [null, 3, { name: '徽章' }] }, '徽章')).toBe(true);
    expect(compMatchesQuery({}, '')).toBe(true);
    expect(compMatchesQuery({}, 'x')).toBe(false);
    expect(compMatchesQuery(123, 'x')).toBe(false);
  });
});

describe('groupCompsByTier', () => {
  it('按 S→A→B→C→D→未分级顺序分组，无有效 rank 时保持源顺序，空组不返回', () => {
    const comps = [
      { id: 's1', tier: 'S' },
      { id: 'c1', tier: 'c' },
      { id: 'x1', tier: 'X' },
      { id: 'a1', tier: 'a' },
      { id: 's2', tier: 'S' },
      { id: 'none1', tier: '' },
      null,
    ];
    const groups = groupCompsByTier(comps);
    expect(groups.map((g) => g.key)).toEqual(['S', 'A', 'C', 'none']);
    expect(groups.map((g) => g.label)).toEqual(['S 级', 'A 级', 'C 级', '未分级']);
    expect(groups.map((g) => g.cls)).toEqual(['tier-s', 'tier-a', 'tier-c', 'tier-none']);
    expect(groups[0].comps.map((c) => c.id)).toEqual(['s1', 's2']);
    expect(groups[1].comps.map((c) => c.id)).toEqual(['a1']);
    expect(groups[2].comps.map((c) => c.id)).toEqual(['c1']);
    expect(groups[3].comps.map((c) => c.id)).toEqual(['x1', 'none1']);
  });

  it('组内按 rank 升序（有限正数优先）；rank<=0/缺失/非有限排最后并保持源顺序', () => {
    const comps = [
      { id: 's-rank-4', tier: 'S', rank: 4 },
      { id: 's-missing', tier: 'S' },
      { id: 's-rank-1', tier: 'S', rank: 1 },
      { id: 's-zero', tier: 'S', rank: 0 },
      { id: 's-rank-2', tier: 'S', rank: 2 },
      { id: 's-neg', tier: 'S', rank: -3 },
      { id: 's-nan', tier: 'S', rank: Number.NaN },
      { id: 's-inf', tier: 'S', rank: Number.POSITIVE_INFINITY },
      { id: 's-rank-3', tier: 'S', rank: 3 },
      { id: 's-string', tier: 'S', rank: '1' },
      { id: 'a-rank-2', tier: 'A', rank: 2 },
      { id: 'a-rank-1', tier: 'A', rank: 1 },
    ];
    const groups = groupCompsByTier(comps);
    expect(groups.map((g) => g.key)).toEqual(['S', 'A']);
    expect(groups[0].comps.map((c) => c.id)).toEqual([
      's-rank-1',
      's-rank-2',
      's-rank-3',
      's-rank-4',
      's-missing',
      's-zero',
      's-neg',
      's-nan',
      's-inf',
      's-string',
    ]);
    expect(groups[1].comps.map((c) => c.id)).toEqual(['a-rank-1', 'a-rank-2']);
    // 同 rank 时保持输入顺序（稳定排序）
    const ties = groupCompsByTier([
      { id: 't1', tier: 'B', rank: 5 },
      { id: 't2', tier: 'B', rank: 2 },
      { id: 't3', tier: 'B', rank: 5 },
      { id: 't4', tier: 'B', rank: 2 },
    ]);
    expect(ties[0].comps.map((c) => c.id)).toEqual(['t2', 't4', 't1', 't3']);
  });

  it('全量顺序 S→A→B→C→D→none', () => {
    const comps = [
      { tier: 'none' },
      { tier: 'D' },
      { tier: 'B' },
      { tier: 'S' },
      { tier: 'C' },
      { tier: 'A' },
    ];
    expect(groupCompsByTier(comps).map((g) => g.key)).toEqual(['S', 'A', 'B', 'C', 'D', 'none']);
  });

  it('空输入 / 非数组返回 []，未知或缺失 tier 归入未分级', () => {
    expect(groupCompsByTier([])).toEqual([]);
    expect(groupCompsByTier(null)).toEqual([]);
    expect(groupCompsByTier(undefined)).toEqual([]);
    const groups = groupCompsByTier([{ id: 'a' }, { id: 'b', tier: undefined }, { id: 'c', tier: 'B' }]);
    expect(groups.map((g) => g.key)).toEqual(['B', 'none']);
    expect(groups[1].comps.map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('findCompById', () => {
  const comps = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'a', name: 'A2' },
    null,
  ];

  it('返回首个匹配，空 id 或未命中返回 null', () => {
    expect(findCompById(comps, 'a')?.name).toBe('A');
    expect(findCompById(comps, 'b')?.name).toBe('B');
    expect(findCompById(comps, 'z')).toBeNull();
    expect(findCompById(comps, '')).toBeNull();
    expect(findCompById(comps, null)).toBeNull();
    expect(findCompById(comps, undefined)).toBeNull();
    expect(findCompById(null, 'a')).toBeNull();
    expect(findCompById(undefined, 'a')).toBeNull();
    expect(findCompById([], 'a')).toBeNull();
  });
});

describe('compStatTiles', () => {
  it('按旧 compStatsGrid 顺序与取值生成 5 个 tile，可选追加评分', () => {
    const stats = {
      avgPlacement: 3.456,
      top4Rate: 0.5123,
      winRate: 0.1234,
      pickRate: 0.1,
      count: 12345.6,
      score: 7.891,
    };
    const tiles = compStatTiles(stats);
    expect(tiles.map((t) => t.label)).toEqual(['平均名次', '前四率', '吃鸡率', '选取率', '场次']);
    expect(tiles.map((t) => t.value)).toEqual(['3.46', '51.23%', '12.34%', '10.00%', '12,346']);
    expect(tiles.map((t) => t.title)).toEqual([
      '平均名次（越低越好）',
      '进入前四名的概率',
      '获得第一名的概率',
      '阵容选取率',
      '样本对局数',
    ]);
    const withScore = compStatTiles(stats, { includeScore: true });
    expect(withScore).toHaveLength(6);
    expect(withScore[5]).toEqual({ label: '评分', value: '7.89', title: 'op.gg 综合评分' });
    expect(compStatTiles(stats, { includeScore: false })).toHaveLength(5);
  });

  it('缺失统计显示 —，零值正常显示 0 / 0.00', () => {
    expect(compStatTiles(null).map((t) => t.value)).toEqual(['—', '—', '—', '—', '—']);
    expect(compStatTiles(undefined).map((t) => t.value)).toEqual(['—', '—', '—', '—', '—']);
    const zero = {
      avgPlacement: 0,
      top4Rate: 0,
      winRate: 0,
      pickRate: 0,
      count: 0,
      score: 0,
    };
    expect(compStatTiles(zero, { includeScore: true }).map((t) => t.value)).toEqual([
      '0.00',
      '0.00%',
      '0.00%',
      '0.00%',
      '0',
      '0.00',
    ]);
  });
});
