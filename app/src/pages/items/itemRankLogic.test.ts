import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RANK_CATEGORY,
  DEFAULT_RANK_SORT_KEY,
  MIN_RANK_GAMES,
  RANK_CATEGORIES,
  RANK_SORT_OPTIONS,
  compareItemStatsRank,
  countRankCategories,
  defaultDirFor,
  findRankCategory,
  isRankEligible,
  normalizeRankSortDir,
  normalizeRankSortKey,
  rankItems,
  rankItemsByCategory,
  statsPlacementRank,
  topStatChampion,
} from './itemRankLogic';
import { makeStat, makeStatChampion } from './__tests__/fixtures';

describe('常量与 4 分类', () => {
  it('MIN_RANK_GAMES = 1000；默认分类 core、默认排序 avgPlacement', () => {
    expect(MIN_RANK_GAMES).toBe(1000);
    expect(DEFAULT_RANK_CATEGORY).toBe('core');
    expect(DEFAULT_RANK_SORT_KEY).toBe('avgPlacement');
    expect(RANK_SORT_OPTIONS.map((o) => o.key)).toEqual([
      'avgPlacement',
      'winRate',
      'top4Rate',
      'totalCount',
    ]);
    expect(RANK_SORT_OPTIONS.map((o) => o.label)).toEqual(['平均名次', '胜率', '前四率', '场次']);
  });

  it('4 个固定分类及中文标签顺序（core → artifact → radiant → emblem）', () => {
    expect(RANK_CATEGORIES.map((c) => c.key)).toEqual(['core', 'artifact', 'radiant', 'emblem']);
    expect(RANK_CATEGORIES.map((c) => c.label)).toEqual(['成装', '神器', '光明装备', '纹章']);
  });

  it('findRankCategory：trim + 小写匹配；未知/空回退 core', () => {
    expect(findRankCategory(' artifact ').key).toBe('artifact');
    expect(findRankCategory('RADIANT').key).toBe('radiant');
    expect(findRankCategory('emblem').key).toBe('emblem');
    expect(findRankCategory('core').key).toBe('core');
    expect(findRankCategory('nope').key).toBe('core');
    expect(findRankCategory('').key).toBe('core');
    expect(findRankCategory(null).key).toBe('core');
    expect(findRankCategory('nope').label).toBe('成装');
  });

  it('排序字段/方向归一与默认方向', () => {
    expect(defaultDirFor('avgPlacement')).toBe('asc');
    expect(defaultDirFor('winRate')).toBe('desc');
    expect(defaultDirFor('top4Rate')).toBe('desc');
    expect(defaultDirFor('totalCount')).toBe('desc');
    expect(normalizeRankSortKey(' winRate ')).toBe('winRate');
    expect(normalizeRankSortKey('totalCount')).toBe('totalCount');
    expect(normalizeRankSortKey('bogus')).toBe('avgPlacement');
    expect(normalizeRankSortKey(null)).toBe('avgPlacement');
    expect(normalizeRankSortDir('asc')).toBe('asc');
    expect(normalizeRankSortDir('DESC', 'winRate')).toBe('desc');
    expect(normalizeRankSortDir('', 'winRate')).toBe('desc');
    expect(normalizeRankSortDir('bogus', 'avgPlacement')).toBe('asc');
  });
});

describe('rankItemsByCategory 与 countRankCategories', () => {
  const items = [
    makeStat({ key: 'C1', category: 'core' }),
    makeStat({ key: 'A1', category: 'artifact' }),
    makeStat({ key: 'C2', category: ' core ' }),
    makeStat({ key: 'U1', category: 'CORE' }),
    makeStat({ key: 'R1', category: 'radiant' }),
    makeStat({ key: 'E1', category: 'emblem' }),
    makeStat({ key: 'W1', category: 'weird' }),
    null,
    undefined,
  ];

  it('按规范化 category 过滤并跳过 null / 非对象；大小写不匹配为精确匹配', () => {
    expect(rankItemsByCategory(items, 'core').map((it) => it.key)).toEqual(['C1', 'C2']);
    expect(rankItemsByCategory(items, 'CORE').map((it) => it.key)).toEqual(['C1', 'C2']);
    expect(rankItemsByCategory(items, 'artifact').map((it) => it.key)).toEqual(['A1']);
    expect(rankItemsByCategory(items, 'radiant').map((it) => it.key)).toEqual(['R1']);
    expect(rankItemsByCategory(items, 'emblem').map((it) => it.key)).toEqual(['E1']);
    expect(rankItemsByCategory(items, 'weird').map((it) => it.key)).toEqual(['W1']);
    expect(rankItemsByCategory(items, 'EMPTY').map((it) => it.key)).toEqual([]);
    expect(rankItemsByCategory(null, 'core')).toEqual([]);
  });

  it('countRankCategories 只统计 4 个排行分类（其他类别不计入）', () => {
    expect(countRankCategories(items)).toEqual({
      core: 2,
      artifact: 1,
      radiant: 1,
      emblem: 1,
    });
    expect(countRankCategories(null)).toEqual({
      core: 0,
      artifact: 0,
      radiant: 0,
      emblem: 0,
    });
  });
});

describe('statsPlacementRank 与 compareItemStatsRank', () => {
  it('名次值：需 totalCount > 0 且 avgPlacement > 0 且有限，否则 Infinity', () => {
    expect(statsPlacementRank(makeStat({ avgPlacement: 4.2, totalCount: 100 }))).toBe(4.2);
    expect(statsPlacementRank(makeStat({ avgPlacement: 0, totalCount: 100 }))).toBe(Number.POSITIVE_INFINITY);
    expect(statsPlacementRank(makeStat({ avgPlacement: -1, totalCount: 100 }))).toBe(Number.POSITIVE_INFINITY);
    expect(statsPlacementRank(makeStat({ avgPlacement: 4.2, totalCount: 0 }))).toBe(Number.POSITIVE_INFINITY);
    expect(statsPlacementRank(makeStat({ avgPlacement: Number.NaN, totalCount: 100 }))).toBe(Number.POSITIVE_INFINITY);
    expect(statsPlacementRank(makeStat({ avgPlacement: Number.POSITIVE_INFINITY, totalCount: 100 }))).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(statsPlacementRank(null)).toBe(Number.POSITIVE_INFINITY);
    expect(statsPlacementRank({})).toBe(Number.POSITIVE_INFINITY);
  });

  it('compareItemStatsRank 默认 avgPlacement 升序 → totalCount 降序 → name zh-CN 升序', () => {
    const low = makeStat({ key: 'L', name: '低名次', avgPlacement: 3.2, totalCount: 10 });
    const high = makeStat({ key: 'H', name: '高名次', avgPlacement: 4.5, totalCount: 9999 });
    const tieSmall = makeStat({ key: 'TS', name: 'Tie', avgPlacement: 4.0, totalCount: 50 });
    const tieBig = makeStat({ key: 'TB', name: 'Tie', avgPlacement: 4.0, totalCount: 200 });
    const nameA = makeStat({ key: 'NA', name: 'Alpha', avgPlacement: 4.0, totalCount: 50 });
    const nameB = makeStat({ key: 'NB', name: 'Beta', avgPlacement: 4.0, totalCount: 50 });
    expect(compareItemStatsRank(low, high)).toBeLessThan(0);
    expect(compareItemStatsRank(high, low)).toBeGreaterThan(0);
    expect(compareItemStatsRank(tieBig, tieSmall)).toBeLessThan(0);
    expect(compareItemStatsRank(nameA, nameB)).toBeLessThan(0);
    expect(compareItemStatsRank(low, low)).toBe(0);
  });

  it('compareItemStatsRank 支持 4 个字段 × 升降序，无效值无论方向均排最后', () => {
    const a = makeStat({ key: 'A', avgPlacement: 3.5, winRate: 0.12, top4Rate: 0.55, totalCount: 2000 });
    const b = makeStat({ key: 'B', avgPlacement: 4.2, winRate: 0.2, top4Rate: 0.5, totalCount: 1000 });
    expect(compareItemStatsRank(a, b, 'avgPlacement', 'asc')).toBeLessThan(0);
    expect(compareItemStatsRank(a, b, 'avgPlacement', 'desc')).toBeGreaterThan(0);
    expect(compareItemStatsRank(a, b, 'winRate', 'desc')).toBeGreaterThan(0);
    expect(compareItemStatsRank(a, b, 'winRate', 'asc')).toBeLessThan(0);
    expect(compareItemStatsRank(a, b, 'top4Rate', 'desc')).toBeLessThan(0);
    expect(compareItemStatsRank(a, b, 'top4Rate', 'asc')).toBeGreaterThan(0);
    expect(compareItemStatsRank(a, b, 'totalCount', 'desc')).toBeLessThan(0);
    expect(compareItemStatsRank(a, b, 'totalCount', 'asc')).toBeGreaterThan(0);

    const invalidAvg = makeStat({ key: 'Bad', avgPlacement: 0, winRate: Number.NaN, totalCount: 100 });
    const valid = makeStat({ key: 'Good', avgPlacement: 5, winRate: 0, top4Rate: 0, totalCount: 100 });
    // avgPlacement=0 无效 → 升序/降序都排最后
    expect(compareItemStatsRank(valid, invalidAvg, 'avgPlacement', 'desc')).toBeLessThan(0);
    expect(compareItemStatsRank(invalidAvg, valid, 'avgPlacement', 'asc')).toBeGreaterThan(0);
    // winRate NaN 无效；显式 0 有效
    expect(compareItemStatsRank(invalidAvg, valid, 'winRate', 'asc')).toBeGreaterThan(0);
    expect(compareItemStatsRank(null, valid, 'top4Rate', 'desc')).toBeGreaterThan(0);
  });
});

describe('rankItems：≥1000 场排名门槛 / 低样本 / 排序', () => {
  const items = [
    makeStat({ key: 'Gun', name: '枪刃', category: 'core', avgPlacement: 3.2, totalCount: 1500, winRate: 0.15, top4Rate: 0.6 }),
    makeStat({ key: 'IE', name: '无尽', category: 'core', avgPlacement: 4.1, totalCount: 1000, winRate: 0.1, top4Rate: 0.45 }),
    makeStat({ key: 'Rab', name: '帽子', category: 'core', avgPlacement: 4.5, totalCount: 2000, winRate: 0.12, top4Rate: 0.5 }),
    makeStat({ key: 'Low', name: '低样本A', category: 'core', avgPlacement: 3.9, totalCount: 999, winRate: 0.3, top4Rate: 0.7 }),
    makeStat({ key: 'Zero', name: '零场', category: 'core', avgPlacement: 0, totalCount: 0 }),
    makeStat({ key: 'Art', name: '收集者', category: 'artifact', avgPlacement: 4.0, totalCount: 1200 }),
    makeStat({ key: 'TieBig', name: '并列B', category: 'artifact', avgPlacement: 4.0, totalCount: 3000, winRate: 0.2 }),
    makeStat({ key: 'TieA', name: '并列A', category: 'artifact', avgPlacement: 4.0, totalCount: 3000, winRate: 0.2 }),
  ];

  it('isRankEligible 边界：999 不参与，1000 参与', () => {
    expect(isRankEligible(makeStat({ totalCount: 999 }))).toBe(false);
    expect(isRankEligible(makeStat({ totalCount: 1000 }))).toBe(true);
    expect(isRankEligible(makeStat({ totalCount: 1001 }))).toBe(true);
    expect(isRankEligible(makeStat({ totalCount: 0 }))).toBe(false);
    expect(isRankEligible(null)).toBe(false);
    expect(isRankEligible({})).toBe(false);
  });

  it('默认 core + avgPlacement 升序：仅 ≥1000 场编号（1..N），低样本无 rank 排在后面', () => {
    const res = rankItems(items, { category: 'core' });
    expect(res.category.key).toBe('core');
    expect(res.sortKey).toBe('avgPlacement');
    expect(res.sortDir).toBe('asc');
    expect(res.ranked.map((r) => [r.rank, r.item.key])).toEqual([
      [1, 'Gun'],
      [2, 'IE'],
      [3, 'Rab'],
    ]);
    expect(res.unranked.map((it) => it.key)).toEqual(['Low', 'Zero']);
    expect(res.total).toBe(5);
  });

  it('缺省 options 时默认分类 core、默认 avgPlacement 升序', () => {
    const res = rankItems(items);
    expect(res.category.key).toBe('core');
    expect(res.sortKey).toBe('avgPlacement');
    expect(res.sortDir).toBe('asc');
    expect(res.ranked).toHaveLength(3);
  });

  it('非排行类别回退默认分类；原数组不被原地修改；null 输入为空', () => {
    const snapshot = items.map((it) => it.key);
    expect(findRankCategory('component').key).toBe('core');
    expect(rankItems(items, { category: 'component' }).category.key).toBe('core');
    expect(rankItems(items, { category: 'core' }).ranked).toHaveLength(3);
    expect(items.map((it) => it.key)).toEqual(snapshot);
    expect(rankItems(null, { category: 'core' }).total).toBe(0);
  });

  it('4 个排序字段 × 升降序：ranked 按所选字段排，低样本仍排在最后且同方向', () => {
    const winDesc = rankItems(items, { category: 'core', sortKey: 'winRate', sortDir: 'desc' });
    expect(winDesc.ranked.map((r) => [r.rank, r.item.key])).toEqual([
      [1, 'Gun'],
      [2, 'Rab'],
      [3, 'IE'],
    ]);
    expect(winDesc.unranked.map((it) => it.key)).toEqual(['Low', 'Zero']);
    const winAsc = rankItems(items, { category: 'core', sortKey: 'winRate', sortDir: 'asc' });
    expect(winAsc.ranked.map((r) => [r.rank, r.item.key])).toEqual([
      [1, 'IE'],
      [2, 'Rab'],
      [3, 'Gun'],
    ]);
    expect(winAsc.unranked.map((it) => it.key)).toEqual(['Zero', 'Low']);

    const top4Desc = rankItems(items, { category: 'core', sortKey: 'top4Rate', sortDir: 'desc' });
    expect(top4Desc.ranked.map((r) => r.item.key)).toEqual(['Gun', 'Rab', 'IE']);
    const countAsc = rankItems(items, { category: 'core', sortKey: 'totalCount', sortDir: 'asc' });
    expect(countAsc.ranked.map((r) => r.item.key)).toEqual(['IE', 'Gun', 'Rab']);

    // 未知字段/方向回退默认
    const fallback = rankItems(items, { category: 'core', sortKey: 'bogus', sortDir: 'bogus' });
    expect(fallback.sortKey).toBe('avgPlacement');
    expect(fallback.sortDir).toBe('asc');
  });

  it('并列规则：主字段相同 → totalCount 降序 → 名称 zh-CN 升序', () => {
    const res = rankItems(items, { category: 'artifact', sortKey: 'avgPlacement', sortDir: 'asc' });
    // 三件 avgPlacement 都是 4.0：TieBig/TieA 的 totalCount 3000 > Art 1200，前两者按名称升序
    expect(res.ranked.map((r) => [r.rank, r.item.key])).toEqual([
      [1, 'TieA'],
      [2, 'TieBig'],
      [3, 'Art'],
    ]);
  });

  it('无效主字段（avgPlacement=0）排最后，但若达到 1000 场仍参与编号（排名末尾）', () => {
    const list = [
      makeStat({ key: 'Bad', name: '无效名次', category: 'core', avgPlacement: 0, totalCount: 1500 }),
      makeStat({ key: 'Ok', name: '正常', category: 'core', avgPlacement: 4.2, totalCount: 1500 }),
    ];
    for (const dir of ['asc', 'desc'] as const) {
      const res = rankItems(list, { category: 'core', sortKey: 'avgPlacement', sortDir: dir });
      expect(res.ranked.map((r) => r.item.key)).toEqual(['Ok', 'Bad']);
      expect(res.ranked.map((r) => r.rank)).toEqual([1, 2]);
    }
  });
});

describe('topStatChampion', () => {
  it('取 champions 中 totalCount 最高项；并列保留靠前项；空/非对象返回 null', () => {
    const item = makeStat({
      champions: [
        makeStatChampion({ characterId: 'A', totalCount: 100 }),
        makeStatChampion({ characterId: 'B', totalCount: 500 }),
        makeStatChampion({ characterId: 'C', totalCount: 500 }),
        makeStatChampion({ characterId: 'D', totalCount: 20 }),
      ],
    });
    expect(topStatChampion(item)?.characterId).toBe('B');
    expect(topStatChampion(makeStat({ champions: [] }))).toBeNull();
    expect(topStatChampion({})).toBeNull();
    expect(topStatChampion(null)).toBeNull();
    const dirty = { champions: [null, makeStatChampion({ characterId: 'X', totalCount: 5 })] };
    expect(topStatChampion(dirty)?.characterId).toBe('X');
    expect(topStatChampion(makeStat({ champions: [makeStatChampion({ characterId: 'Y' }), makeStatChampion({ characterId: 'Z' })] }))?.characterId).toBe('Y');
  });
});
