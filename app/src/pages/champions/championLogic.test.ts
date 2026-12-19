import { describe, expect, it } from 'vitest';
import {
  BASE_STAT_FIELDS,
  COST_FILTER_OPTIONS,
  abilityViewOf,
  asChampionLike,
  baseStatsEntries,
  costLabelOf,
  isRecord,
  normalizeCostList,
  resolveStatValue,
  roleText,
  selectVisibleChampions,
  toCacheInfo,
  toStatusMeta,
  toggleCostFilter,
} from './championLogic';

interface TestChampion {
  key: string;
  name: string;
  cost?: unknown;
  role?: unknown;
  stats?: unknown;
  ability?: unknown;
  traits?: unknown;
  unlock?: unknown;
  [key: string]: unknown;
}

function hero(key: string, name: string, cost: unknown, stats?: unknown, traits?: unknown): TestChampion {
  return { key, name, cost, stats, traits };
}

describe('费用 chips 选项', () => {
  it('顺序为 1、2、3、4、5 费、五费+，带对应费用类', () => {
    expect(COST_FILTER_OPTIONS.map((o) => o.value)).toEqual([1, 2, 3, 4, 5, '5+']);
    expect(COST_FILTER_OPTIONS.map((o) => o.label)).toEqual([
      '1 费',
      '2 费',
      '3 费',
      '4 费',
      '5 费',
      '五费+',
    ]);
    expect(COST_FILTER_OPTIONS.map((o) => o.cls)).toEqual([
      'cost-1',
      'cost-2',
      'cost-3',
      'cost-4',
      'cost-5',
      'cost-plus',
    ]);
  });
});

describe('toggleCostFilter / normalizeCostList', () => {
  it('全部清空；点击 token 追加并按费用排序，再点移除', () => {
    const first = toggleCostFilter([], '5+');
    expect(first).toEqual(['5+']);
    const addFive = toggleCostFilter(first, '5');
    expect(addFive).toEqual([5, '5+']);
    const addOne = toggleCostFilter(addFive, '1');
    expect(addOne).toEqual([1, 5, '5+']);
    expect(toggleCostFilter(addOne, '5')).toEqual([1, '5+']);
    expect(toggleCostFilter(addOne, 'all')).toEqual([]);
    // 对同一 token 再次切换可取消
    expect(toggleCostFilter(['5+'], '5+')).toEqual([]);
  });

  it('别名归一化与非法 token 容错；normalizeCostList 去重排序', () => {
    expect(toggleCostFilter([], '5plus')).toEqual(['5+']);
    expect(toggleCostFilter([], '5P')).toEqual(['5+']);
    expect(toggleCostFilter([1], 'bad')).toEqual([1]);
    expect(toggleCostFilter([], null)).toEqual([]);
    expect(toggleCostFilter([3, 1], '2')).toEqual([1, 2, 3]);
    expect(normalizeCostList(['5+', 1, '5p', 'bad', 0, null, 1])).toEqual([1, '5+']);
    expect(normalizeCostList(undefined)).toEqual([]);
  });
});

describe('selectVisibleChampions（搜索 + 费用多选 + 默认名次排行）', () => {
  const list: (TestChampion | null)[] = [
    hero('c5', '五费英雄', 5, { avgPlacement: 4.5, totalCount: 100 }, [{ name: '法师' }]),
    hero('c7', '七费英雄', 7, { avgPlacement: 4.1, totalCount: 80 }, [{ name: '龙族' }]),
    hero('c1', '一费英雄', 1, { avgPlacement: 3.9, totalCount: 50 }, [{ name: '战士' }]),
    hero('c3', '三费法师', 3, { avgPlacement: 4.2, totalCount: 200 }, [{ name: '法师' }]),
    hero('zero', '零场英雄', 1, { avgPlacement: 1.2, totalCount: 0 }),
    hero('missing', '无统计英雄', 2, undefined),
    null,
  ];

  it('默认按 avgPlacement 升序；0 场/缺失排最后，保持稳定', () => {
    const out = selectVisibleChampions(list, '', []);
    expect(out.map((c) => c.key)).toEqual(['c1', 'c7', 'c3', 'c5', 'zero', 'missing']);
  });

  it('五费+ 仅匹配 cost > 5（不含 5 费）；1–5 费精确匹配；多选取并集', () => {
    expect(selectVisibleChampions(list, '', ['5+']).map((c) => c.key)).toEqual(['c7']);
    expect(selectVisibleChampions(list, '', [5]).map((c) => c.key)).toEqual(['c5']);
    expect(selectVisibleChampions(list, '', [5, '5+']).map((c) => c.key)).toEqual(['c7', 'c5']);
    expect(selectVisibleChampions(list, '', [1, 7]).map((c) => c.key)).toEqual(['c1', 'c7', 'zero']);
    expect(selectVisibleChampions(list, '', ['1']).map((c) => c.key)).toEqual(['c1', 'zero']);
  });

  it('搜索按名称/羁绊（大小写无关、trim），筛选后仍保持名次排序', () => {
    expect(selectVisibleChampions(list, '法师', []).map((c) => c.key)).toEqual(['c3', 'c5']);
    expect(selectVisibleChampions(list, ' 法师 ', []).map((c) => c.key)).toEqual(['c3', 'c5']);
    expect(selectVisibleChampions(list, '法师', ['5+'])).toEqual([]);
    expect(selectVisibleChampions(list, '法师', [5]).map((c) => c.key)).toEqual(['c5']);
    expect(selectVisibleChampions(list, '不存在', [])).toEqual([]);
    expect(selectVisibleChampions(null, '', [])).toEqual([]);
  });

  it('非法费用 token 被忽略，不误伤结果', () => {
    expect(selectVisibleChampions(list, '', [null, 'bad'])).toHaveLength(6);
  });
});

describe('文案与角色', () => {
  it('roleText：已知 role 映射中文，未知非空原样返回，空返回空串', () => {
    expect(roleText('carry')).toBe('核心输出');
    expect(roleText('tank')).toBe('前排坦克');
    expect(roleText('cap')).toBe('功能位');
    expect(roleText('other')).toBe('其他');
    expect(roleText('APCaster')).toBe('魔法术士');
    expect(roleText('APCarry')).toBe('魔法射手');
    expect(roleText('APCASTER')).toBe('魔法术士');
    expect(roleText('APTank')).toBe('魔法坦克');
    expect(roleText('  Mage  ')).toBe('Mage');
    expect(roleText('')).toBe('');
    expect(roleText(undefined)).toBe('');
  });

  it('costLabelOf', () => {
    expect(costLabelOf(5)).toBe('5 费');
    expect(costLabelOf('7')).toBe('7 费');
    expect(costLabelOf(0)).toBe('费用未知');
    expect(costLabelOf(undefined)).toBe('费用未知');
  });
});

describe('技能描述清洗', () => {
  it('abilityViewOf 先 sanitizeGameText 再展示（未知占位符去掉）', () => {
    const view = abilityViewOf({
      ability: {
        name: '欺诈宝珠',
        description: '造成 %i:scaleAP% 伤害，获得 %i:unknown% 与 %i:Gold% 金币\n第二行',
        imageUrl: 'https://img.test/a.png',
      },
    });
    expect(view.name).toBe('欺诈宝珠');
    expect(view.description).toBe('造成 （法强加成） 伤害，获得  与 （金币） 金币\n第二行');
    expect(view.imageUrl).toBe('https://img.test/a.png');
    expect(view.description).not.toContain('%i:');
  });

  it('缺字段 / 非对象不崩溃', () => {
    expect(abilityViewOf(null)).toEqual({ name: '', description: '', imageUrl: '' });
    expect(abilityViewOf({ ability: 'bad' })).toEqual({ name: '', description: '', imageUrl: '' });
  });
});

describe('基础属性探测', () => {
  it('resolveStatValue：数字/字符串/对象 pick 字段', () => {
    expect(resolveStatValue(650)).toBe('650');
    expect(resolveStatValue(0.75)).toBe('0.75');
    expect(resolveStatValue(0.123456)).toBe('0.12');
    expect(resolveStatValue(' 40 ')).toBe('40');
    expect(resolveStatValue({ base: 12, value: 99 })).toBe('12');
    expect(resolveStatValue({ base: null, flat: '', total: 55 })).toBe('55');
    // 非空字符串优先返回（与旧 resolveStatValue 一致）
    expect(resolveStatValue({ flat: 'bad', total: 55 })).toBe('bad');
    expect(resolveStatValue(NaN)).toBe('');
    expect(resolveStatValue(null)).toBe('');
    expect(resolveStatValue(true)).toBe('');
  });

  it('来源顺序 detail.baseStats → detail.attributes → champ.baseStats → champ.attributes → champ.stats → detail.stats', () => {
    const entries = baseStatsEntries(
      { baseStats: { hp: 500, armor: 20 }, stats: { armor: 99, range: 3 } },
      { attributes: { attackSpeed: { base: 0.7 } }, stats: { damage: 55 } },
    );
    expect(entries.map((e) => e.label)).toEqual(['生命值', '攻击力', '护甲', '攻速', '攻击距离']);
    expect(entries.map((e) => e.value)).toEqual(['500', '55', '20', '0.7', '3']);
  });

  it('字段别名与缺省跳过；无来源返回空数组', () => {
    const entries = baseStatsEntries(
      { ability: {} },
      {
        baseStats: {
          health: 900,
          ad: 60,
          baseArmor: 30,
          mr: 25,
          baseAs: 0.8,
          attackRange: 2,
          baseMana: 80,
          startMana: 20,
          crit: 0.25,
        },
      },
    );
    expect(entries.map((e) => e.label)).toEqual(BASE_STAT_FIELDS.map((f) => f.label));
    expect(entries.map((e) => e.value)).toEqual(['900', '60', '30', '25', '0.8', '2', '80', '20', '0.25']);
    expect(baseStatsEntries({}, {})).toEqual([]);
    expect(baseStatsEntries(null, null)).toEqual([]);
  });
});

describe('状态/缓存归一化与外形守卫', () => {
  it('toStatusMeta / toCacheInfo 容错', () => {
    expect(toStatusMeta({ patch: '19.2', version: 2, region: 'kr', updatedAt: null, extra: 1 })).toEqual({
      patch: '19.2',
      version: '2',
      region: 'kr',
      updatedAt: null,
    });
    expect(toStatusMeta('bad')).toBeNull();
    expect(toCacheInfo({ fromCache: 1, cachedAt: '2026-12-17T00:00:00Z' })).toEqual({
      fromCache: true,
      cachedAt: '2026-12-17T00:00:00Z',
    });
    expect(toCacheInfo(null)).toBeNull();
  });

  it('isRecord / asChampionLike', () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord(null)).toBe(false);
    expect(isRecord('x')).toBe(false);
    const source = { key: 'K', name: '名', cost: 3 };
    expect(asChampionLike(source)).toBe(source);
    const empty = asChampionLike(null);
    expect(empty.name).toBe('');
    expect(empty.traits).toEqual([]);
    expect(empty.stats.totalCount).toBe(0);
    expect(empty.ability.name).toBe('');
  });
});
