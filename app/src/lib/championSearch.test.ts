import { describe, expect, it } from 'vitest';
import {
  COST_FIVE_PLUS,
  costFilterText,
  costMatchesFilters,
  costTokenSelected,
  costTokenSortValue,
  filterChampions,
  filterHeroesByNameTraits,
  normalizeCostToken,
  rankPlacement,
  sortChampionsByPlacement,
} from './championSearch';

interface Hero {
  id: string;
  name: string;
  traits?: unknown;
  cost?: unknown;
}

describe('filterHeroesByNameTraits', () => {
  const list: (Hero | null)[] = [
    { id: 'ahri', name: 'Ahri', traits: [{ name: '法师' }, { name: 'K/DA' }], cost: 2 },
    { id: 'garen', name: '盖伦', traits: [{ name: '战士' }], cost: 1 },
    { id: 'naked', name: '无羁绊英雄' },
    { id: 'strTrait', name: '怪数据', traits: 'bad' },
    { id: 'nullTrait', name: '空羁绊', traits: [null, 1, { name: '刺客' }] },
    null,
  ];

  it('按名称 / 羁绊匹配，大小写不敏感并 trim', () => {
    expect(filterHeroesByNameTraits(list, 'ahri').map((c) => c.id)).toEqual(['ahri']);
    expect(filterHeroesByNameTraits(list, ' AHRI ').map((c) => c.id)).toEqual(['ahri']);
    expect(filterHeroesByNameTraits(list, '法师').map((c) => c.id)).toEqual(['ahri']);
    expect(filterHeroesByNameTraits(list, 'k/da').map((c) => c.id)).toEqual(['ahri']);
    expect(filterHeroesByNameTraits(list, '盖').map((c) => c.id)).toEqual(['garen']);
    expect(filterHeroesByNameTraits(list, '刺客').map((c) => c.id)).toEqual(['nullTrait']);
    expect(filterHeroesByNameTraits(list, '不存在')).toEqual([]);
  });

  it('空 query 返回全部对象条目，过滤 null 条目；非数组返回 []', () => {
    expect(filterHeroesByNameTraits(list, '').map((c) => c.id)).toEqual([
      'ahri',
      'garen',
      'naked',
      'strTrait',
      'nullTrait',
    ]);
    expect(filterHeroesByNameTraits(list, '   ')).toHaveLength(5);
    expect(filterHeroesByNameTraits(list, null)).toHaveLength(5);
    expect(filterHeroesByNameTraits(null, 'ahri')).toEqual([]);
    expect(filterHeroesByNameTraits(undefined, 'ahri')).toEqual([]);
    expect(filterHeroesByNameTraits([], 'ahri')).toEqual([]);
  });

  it('非数组 traits 不当作羁绊名匹配', () => {
    expect(filterHeroesByNameTraits(list, 'bad')).toEqual([]);
    expect(filterHeroesByNameTraits(list, '怪数据').map((c) => c.id)).toEqual(['strTrait']);
  });
});

describe('sortChampionsByPlacement', () => {
  const hero = (id: string, stats?: unknown): { id: string; stats?: unknown } => ({ id, stats });

  it('avgPlacement 升序；0 场 / 缺失 / <=0 排最后；并列 totalCount 降序且稳定', () => {
    const list = [
      hero('zero', { avgPlacement: 1.5, totalCount: 0 }),
      hero('bad', { avgPlacement: 4.2, totalCount: 100 }),
      hero('good', { avgPlacement: 3.8, totalCount: 50 }),
      hero('missing', {}),
      hero('nan', { avgPlacement: NaN, totalCount: 100 }),
      hero('neg', { avgPlacement: -1, totalCount: 100 }),
      hero('zeroAvg', { avgPlacement: 0, totalCount: 100 }),
      hero('tieA', { avgPlacement: 4.2, totalCount: 200 }),
      hero('tieB', { avgPlacement: 4.2, totalCount: 200 }),
      null,
    ];
    expect(sortChampionsByPlacement(list).map((c) => c.id)).toEqual([
      'good',
      'tieA',
      'tieB',
      'bad',
      'nan',
      'neg',
      'zeroAvg',
      'zero',
      'missing',
    ]);
  });

  it('只有有效样本参与名次比较，字符串数字可解析', () => {
    const list = [
      hero('a', { avgPlacement: '4.0', totalCount: '10' }),
      hero('b', { avgPlacement: 4.5, totalCount: 100 }),
      hero('c', { avgPlacement: 3.9, totalCount: '5' }),
    ];
    expect(sortChampionsByPlacement(list).map((c) => c.id)).toEqual(['c', 'a', 'b']);
  });

  it('不修改入参数组；空/非数组返回 []；缺 stats 容错', () => {
    const a = hero('a', { avgPlacement: 4, totalCount: 10 });
    const b = hero('b', { avgPlacement: 3, totalCount: 10 });
    const input = [a, b];
    expect(sortChampionsByPlacement(input).map((c) => c.id)).toEqual(['b', 'a']);
    expect(input.map((c) => c.id)).toEqual(['a', 'b']);
    expect(sortChampionsByPlacement(null)).toEqual([]);
    expect(sortChampionsByPlacement(undefined)).toEqual([]);
    expect(sortChampionsByPlacement([])).toEqual([]);
    expect(sortChampionsByPlacement([hero('x'), hero('y', 'bad')]).map((c) => c.id)).toEqual(['x', 'y']);
  });

  it('rankPlacement 有效值规则', () => {
    expect(rankPlacement(3.5, 10)).toBe(3.5);
    expect(rankPlacement('3.5', '10')).toBe(3.5);
    expect(rankPlacement(3.5, 0)).toBe(Number.POSITIVE_INFINITY);
    expect(rankPlacement(0, 10)).toBe(Number.POSITIVE_INFINITY);
    expect(rankPlacement(-1, 10)).toBe(Number.POSITIVE_INFINITY);
    expect(rankPlacement(undefined, 10)).toBe(Number.POSITIVE_INFINITY);
    expect(rankPlacement(Infinity, 10)).toBe(Number.POSITIVE_INFINITY);
    expect(rankPlacement(3.5, -1)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('费用筛选（五费+ / 7 费边界）', () => {
  it('normalizeCostToken 归一化 token', () => {
    expect(COST_FIVE_PLUS).toBe('5+');
    expect(normalizeCostToken('5+')).toBe('5+');
    expect(normalizeCostToken(' 5PLUS ')).toBe('5+');
    expect(normalizeCostToken('5p')).toBe('5+');
    expect(normalizeCostToken(3)).toBe(3);
    expect(normalizeCostToken(' 3.6 ')).toBe(4);
    expect(normalizeCostToken(0)).toBeNull();
    expect(normalizeCostToken(-1)).toBeNull();
    expect(normalizeCostToken('abc')).toBeNull();
    expect(normalizeCostToken(null)).toBeNull();
    expect(normalizeCostToken(undefined)).toBeNull();
  });

  it('costMatchesFilters：1–5 精确；5+ 只匹配 cost > 5（不含 5 费，含 6/7 费）', () => {
    expect(costMatchesFilters(5, [])).toBe(true);
    expect(costMatchesFilters(undefined, null)).toBe(true);
    expect(costMatchesFilters(5, [5])).toBe(true);
    expect(costMatchesFilters(5, ['5'])).toBe(true);
    expect(costMatchesFilters(4, [5])).toBe(false);
    expect(costMatchesFilters(5, ['5+'])).toBe(false);
    expect(costMatchesFilters(6, ['5+'])).toBe(true);
    expect(costMatchesFilters(7, ['5+'])).toBe(true);
    expect(costMatchesFilters('7', ['5+'])).toBe(true);
    expect(costMatchesFilters(5.4, ['5+'])).toBe(false);
    expect(costMatchesFilters(5.5, ['5+'])).toBe(true);
    expect(costMatchesFilters(0, ['5+'])).toBe(false);
    expect(costMatchesFilters(undefined, ['5+'])).toBe(false);
    expect(costMatchesFilters(7, [1, '5+'])).toBe(true);
    expect(costMatchesFilters(7, ['5+', '5plus'])).toBe(true);
    expect(costMatchesFilters(1, ['5+', '5plus'])).toBe(false);
    expect(costMatchesFilters(2, [1, '5+'])).toBe(false);
    // 直接传入未归一化 token（未命中任何合法档）
    expect(costMatchesFilters(2, ['bad'])).toBe(false);
  });

  it('filterChampions 组合搜索与费用，保留原顺序并跳过 null', () => {
    const champs: (Hero | null)[] = [
      { id: 'a', name: '阿狸', traits: [{ name: '法师' }], cost: 2 },
      { id: 'b', name: '盖伦', traits: [{ name: '战士' }], cost: 1 },
      { id: 'c', name: '五费卡', traits: [], cost: 5 },
      { id: 'd', name: '七费龙', traits: [{ name: '龙' }], cost: 7 },
      { id: 'e', name: '六费怪', traits: [], cost: 6 },
      null,
    ];
    expect(filterChampions(champs, { costs: ['5+'] }).map((c) => c.id)).toEqual(['d', 'e']);
    expect(filterChampions(champs, { costs: [5] }).map((c) => c.id)).toEqual(['c']);
    expect(filterChampions(champs, { costs: [1, '5+'] }).map((c) => c.id)).toEqual(['b', 'd', 'e']);
    expect(filterChampions(champs, { query: '法师' }).map((c) => c.id)).toEqual(['a']);
    expect(filterChampions(champs, { query: ' 龙 ', costs: ['5+'] }).map((c) => c.id)).toEqual(['d']);
    expect(filterChampions(champs, { query: '法师', costs: ['5+'] })).toEqual([]);
    expect(filterChampions(champs, { costs: [3] })).toEqual([]);
    expect(filterChampions(champs, { costs: ['bad', 0, -1] }).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(filterChampions(champs, null).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(filterChampions(champs).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(filterChampions(null, { query: 'x' })).toEqual([]);
    expect(filterChampions(undefined)).toEqual([]);
  });

  it('费用 token 工具函数', () => {
    expect(costTokenSortValue('5+')).toBe(100);
    expect(costTokenSortValue(3)).toBe(3);
    expect(costTokenSortValue('2')).toBe(2);
    expect(costTokenSelected([1, '5+'], '5PLUS')).toBe(true);
    expect(costTokenSelected([1], '5+')).toBe(false);
    expect(costTokenSelected([1], 'bad')).toBe(false);
    expect(costTokenSelected(null, 1)).toBe(false);
    expect(costFilterText([1, '5+', 'bad', 3])).toBe('1 费 / 五费+ / 3 费');
    expect(costFilterText([])).toBe('');
    expect(costFilterText(null)).toBe('');
  });
});
