import { describe, expect, it } from 'vitest';
import type { Augment } from '../../types';
import {
  AUG_TIERS,
  DEFAULT_AUGMENT_FILTERS,
  RARITY_FILTER_OPTIONS,
  RARITY_LABELS,
  TIER_FILTER_OPTIONS,
  filterAugments,
  groupAugments,
  normalizeOpTier,
  rarityKey,
  rarityLabel,
  tierClassName,
  tierLabelText,
  toRarityFilterValue,
  toTierFilterValue,
} from './augmentLogic';

function makeAugment(overrides: Partial<Augment> = {}): Augment {
  return {
    key: 'aug-1',
    name: '测试符文',
    description: '测试描述',
    imageUrl: 'https://example.com/aug.png',
    rarity: 'gold',
    opTier: 'A',
    ...overrides,
  };
}

const LIST: Augment[] = [
  makeAugment({ key: 'a', name: '法术风暴', description: '获得 %i:scaleAP% 法强', opTier: 'OP', rarity: 'gold' }),
  makeAugment({ key: 'b', name: '钢铁壁垒', description: '获得护甲', opTier: 'S', rarity: 'silver' }),
  makeAugment({ key: 'c', name: '棱彩之力', description: '施放技能后获得 Star 效果', opTier: 'A', rarity: 'prismatic' }),
  makeAugment({ key: 'd', name: '旧日余晖', description: '法术伤害提升', opTier: 'B', rarity: 'gold' }),
  makeAugment({ key: 'e', name: '奇怪符文', description: '未知效果', opTier: 'C', rarity: 'mythic' }),
];

/** 脏数据：非对象、缺字段、非法 opTier/稀有度、大小写混杂。 */
const DIRTY_LIST: unknown[] = [
  null,
  undefined,
  42,
  'RAW_TEXT',
  { name: '缺失评级' },
  { key: 'd', name: 'D 级符文', description: '描述', imageUrl: '', rarity: 'Gold', opTier: 'd' },
  { key: 'o', name: '其他符文', description: '描述', imageUrl: '', rarity: 'mythic', opTier: 'OTHER' },
];

describe('normalizeOpTier', () => {
  it('合法评级大小写/空白不敏感', () => {
    expect(normalizeOpTier('OP')).toBe('OP');
    expect(normalizeOpTier('op')).toBe('OP');
    expect(normalizeOpTier(' s ')).toBe('S');
    expect(normalizeOpTier('\ta\n')).toBe('A');
    expect(normalizeOpTier('b')).toBe('B');
    expect(normalizeOpTier('C')).toBe('C');
  });

  it('非法/缺失归 OTHER', () => {
    for (const bad of ['D', 'OP+', 'other', '', '   ', null, undefined, 0, {}, 'SS']) {
      expect(normalizeOpTier(bad)).toBe('OTHER');
    }
  });
});

describe('rarityKey / rarityLabel', () => {
  it('rarityKey 归一 gold/silver/prismatic，其余 unknown', () => {
    expect(rarityKey('Gold')).toBe('gold');
    expect(rarityKey(' silver ')).toBe('silver');
    expect(rarityKey('PRISMATIC')).toBe('prismatic');
    for (const bad of ['mythic', '', '  ', null, undefined, 1, {}]) {
      expect(rarityKey(bad)).toBe('unknown');
    }
  });

  it('rarityLabel 已知转中文，未知保留原文，空则“稀有度未知”', () => {
    expect(rarityLabel('gold')).toBe('黄金');
    expect(rarityLabel('SILVER')).toBe('白银');
    expect(rarityLabel(' prismatic ')).toBe('棱彩');
    expect(rarityLabel(' Mythic ')).toBe('Mythic');
    expect(rarityLabel('')).toBe('稀有度未知');
    expect(rarityLabel(null)).toBe('稀有度未知');
    expect(rarityLabel(undefined)).toBe('稀有度未知');
    expect(rarityLabel(123)).toBe('123');
  });
});

describe('常量与展示/筛选值辅助', () => {
  it('AUG_TIERS 分组顺序固定为 OP → S → A → B → C → 其他', () => {
    expect(AUG_TIERS.map((tier) => tier.key)).toEqual(['OP', 'S', 'A', 'B', 'C', 'OTHER']);
    expect(AUG_TIERS.map((tier) => tier.label)).toEqual(['OP', 'S', 'A', 'B', 'C', '其他']);
    expect(AUG_TIERS.map((tier) => tier.title)).toEqual([
      'OP 级符文',
      'S 级符文',
      'A 级符文',
      'B 级符文',
      'C 级符文',
      '其他评级',
    ]);
  });

  it('筛选选项与稀有度标签文案对齐旧页面', () => {
    expect(TIER_FILTER_OPTIONS).toEqual([
      { value: 'all', label: '全部评级' },
      { value: 'OP', label: 'OP' },
      { value: 'S', label: 'S' },
      { value: 'A', label: 'A' },
      { value: 'B', label: 'B' },
      { value: 'C', label: 'C' },
      { value: 'OTHER', label: '其他' },
    ]);
    expect(RARITY_FILTER_OPTIONS).toEqual([
      { value: 'all', label: '全部稀有度' },
      { value: 'gold', label: '黄金（金）' },
      { value: 'silver', label: '白银（银）' },
      { value: 'prismatic', label: '棱彩' },
    ]);
    expect(RARITY_LABELS).toEqual({
      gold: '黄金',
      silver: '白银',
      prismatic: '棱彩',
      unknown: '稀有度未知',
    });
    expect(DEFAULT_AUGMENT_FILTERS).toEqual({ opTier: 'all', rarity: 'all' });
  });

  it('tierLabelText / tierClassName 处理合法与非法评级', () => {
    expect(tierLabelText('OP')).toBe('OP');
    expect(tierLabelText('op')).toBe('OP');
    expect(tierLabelText('S')).toBe('S');
    expect(tierLabelText('OTHER')).toBe('其他');
    expect(tierLabelText('D')).toBe('其他');
    expect(tierLabelText(null)).toBe('其他');

    expect(tierClassName('OP')).toBe('op');
    expect(tierClassName('s')).toBe('s');
    expect(tierClassName('C')).toBe('c');
    expect(tierClassName('OTHER')).toBe('other');
    expect(tierClassName(undefined)).toBe('other');
  });

  it('下拉值收窄：只接受合法选项，非法回退 all', () => {
    for (const value of ['all', 'OP', 'S', 'A', 'B', 'C', 'OTHER']) {
      expect(toTierFilterValue(value)).toBe(value);
    }
    for (const bad of ['op', 'D', 'unknown', '', null, undefined, 1]) {
      expect(toTierFilterValue(bad)).toBe('all');
    }
    for (const value of ['all', 'gold', 'silver', 'prismatic']) {
      expect(toRarityFilterValue(value)).toBe(value);
    }
    for (const bad of ['GOLD', 'unknown', 'mythic', '', null, undefined, 1]) {
      expect(toRarityFilterValue(bad)).toBe('all');
    }
  });
});

describe('filterAugments', () => {
  it('空/非数组返回 []；非对象项被忽略；保持源顺序且不修改输入', () => {
    expect(filterAugments(null)).toEqual([]);
    expect(filterAugments(undefined)).toEqual([]);
    expect(filterAugments('not-array')).toEqual([]);
    expect(filterAugments({})).toEqual([]);
    expect(filterAugments([])).toEqual([]);
    expect(filterAugments(DIRTY_LIST).map((aug) => aug.name)).toEqual(['缺失评级', 'D 级符文', '其他符文']);

    const snapshot = [...LIST];
    const out = filterAugments(LIST);
    expect(out).toEqual(LIST);
    expect(out).not.toBe(LIST);
    expect(LIST).toEqual(snapshot);
  });

  it('搜索名称/描述：trim + 大小写不敏感，也匹配原始占位符文本', () => {
    expect(filterAugments(LIST, { query: '法术' }).map((aug) => aug.key)).toEqual(['a', 'd']);
    expect(filterAugments(LIST, { query: '  STAR  ' }).map((aug) => aug.key)).toEqual(['c']);
    expect(filterAugments(LIST, { query: 'scaleap' }).map((aug) => aug.key)).toEqual(['a']);
    expect(filterAugments(LIST, { query: '不存在' })).toEqual([]);
    expect(filterAugments(LIST, { query: '   ' })).toEqual(LIST);
    expect(filterAugments(LIST, { query: '' })).toEqual(LIST);
    expect(filterAugments(LIST, { query: null })).toEqual(LIST);
  });

  it('opTier 过滤：all/空不过滤；OTHER 匹配非 OP/S/A/B/C；非法值按 OTHER 口径', () => {
    expect(filterAugments(LIST, { opTier: 'OP' }).map((aug) => aug.key)).toEqual(['a']);
    expect(filterAugments(LIST, { opTier: 'S' }).map((aug) => aug.key)).toEqual(['b']);
    expect(filterAugments(LIST, { opTier: 's' }).map((aug) => aug.key)).toEqual(['b']);
    expect(filterAugments(LIST, { opTier: 'all' })).toEqual(LIST);
    expect(filterAugments(LIST, { opTier: '' })).toEqual(LIST);
    expect(filterAugments(LIST, { opTier: 'OTHER' })).toEqual([]);

    expect(filterAugments(DIRTY_LIST, { opTier: 'OTHER' }).map((aug) => aug.name)).toEqual([
      '缺失评级',
      'D 级符文',
      '其他符文',
    ]);
    expect(filterAugments(DIRTY_LIST, { opTier: 'D' }).map((aug) => aug.name)).toEqual([
      '缺失评级',
      'D 级符文',
      '其他符文',
    ]);
  });

  it('rarity 过滤：大小写/空白不敏感；unknown 不匹配任何已知识别值', () => {
    expect(filterAugments(LIST, { rarity: 'gold' }).map((aug) => aug.key)).toEqual(['a', 'd']);
    expect(filterAugments(LIST, { rarity: 'SILVER' }).map((aug) => aug.key)).toEqual(['b']);
    expect(filterAugments(LIST, { rarity: ' prismatic ' }).map((aug) => aug.key)).toEqual(['c']);
    expect(filterAugments(LIST, { rarity: 'all' })).toEqual(LIST);
    expect(filterAugments(LIST, { rarity: '' })).toEqual(LIST);
    expect(filterAugments(LIST, { rarity: 'mythic' })).toEqual([]);
    expect(filterAugments(DIRTY_LIST, { rarity: 'gold' }).map((aug) => aug.name)).toEqual(['D 级符文']);
  });

  it('组合过滤与 opts 为空时不过滤', () => {
    expect(filterAugments(LIST, { query: '法术', opTier: 'OP', rarity: 'gold' }).map((aug) => aug.key)).toEqual(['a']);
    expect(filterAugments(LIST, { query: '法术', opTier: 'S', rarity: 'gold' })).toEqual([]);
    expect(filterAugments(LIST, null)).toEqual(LIST);
    expect(filterAugments(LIST, undefined)).toEqual(LIST);
  });
});

describe('groupAugments', () => {
  it('按 OP → S → A → B → C → 其他 分组，空组省略，组内保持源顺序', () => {
    const messy: Augment[] = [
      makeAugment({ key: 'b1', name: 'B1', opTier: 'B' }),
      makeAugment({ key: 'op1', name: 'OP1', opTier: 'OP' }),
      makeAugment({ key: 'c1', name: 'C1', opTier: 'C' }),
      makeAugment({ key: 'op2', name: 'OP2', opTier: 'OP' }),
      makeAugment({ key: 'a1', name: 'A1', opTier: 'A' }),
      makeAugment({ key: 'b2', name: 'B2', opTier: 'B' }),
    ];
    const groups = groupAugments(messy);
    expect(groups.map((group) => group.key)).toEqual(['OP', 'A', 'B', 'C']);
    expect(groups.map((group) => group.label)).toEqual(['OP', 'A', 'B', 'C']);
    expect(groups.map((group) => group.title)).toEqual(['OP 级符文', 'A 级符文', 'B 级符文', 'C 级符文']);
    expect(groups.map((group) => group.items.length)).toEqual([2, 1, 2, 1]);
    expect(groups[0].items.map((aug) => aug.key)).toEqual(['op1', 'op2']);
    expect(groups[2].items.map((aug) => aug.key)).toEqual(['b1', 'b2']);
  });

  it('缺失/非法 opTier 归入“其他评级”，非对象项忽略，空输入返回 []', () => {
    expect(groupAugments(null)).toEqual([]);
    expect(groupAugments(undefined)).toEqual([]);
    expect(groupAugments('not-array')).toEqual([]);
    expect(groupAugments([])).toEqual([]);

    const dirtyGroups = groupAugments(DIRTY_LIST);
    expect(dirtyGroups.map((group) => group.key)).toEqual(['OTHER']);
    expect(dirtyGroups[0].label).toBe('其他');
    expect(dirtyGroups[0].title).toBe('其他评级');
    expect(dirtyGroups[0].items.map((aug) => aug.name)).toEqual(['缺失评级', 'D 级符文', '其他符文']);

    const mixed = groupAugments([...LIST, ...DIRTY_LIST]);
    expect(mixed.map((group) => group.key)).toEqual(['OP', 'S', 'A', 'B', 'C', 'OTHER']);
    expect(mixed[5].items.map((aug) => aug.name)).toEqual(['缺失评级', 'D 级符文', '其他符文']);
  });
});
