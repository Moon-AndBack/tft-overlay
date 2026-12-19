import { describe, expect, it } from 'vitest';
import { itemCategoryLabel, rarityLabel, regionLabel, tierLabel, windowLabel } from './labels';

/** op.gg comps 数据 availableTiers 的 11 个实际段位 code。 */
const AVAILABLE_TIERS = [
  'CHALLENGER',
  'GRANDMASTER',
  'MASTER',
  'DIAMOND',
  'EMERALD',
  'PLATINUM',
  'GOLD',
  'SILVER',
  'BRONZE',
  'IRON',
  'UNRANKED',
] as const;

/** op.gg comps 数据 availableRegions 的 16 个实际区域 code。 */
const AVAILABLE_REGIONS = [
  'global',
  'br',
  'eune',
  'euw',
  'jp',
  'kr',
  'lan',
  'las',
  'me',
  'na',
  'oce',
  'ru',
  'sg',
  'tr',
  'tw',
  'vn',
] as const;

describe('tierLabel：段位 code → 中文', () => {
  it('覆盖 availableTiers 全部 11 档单段位', () => {
    expect(AVAILABLE_TIERS.map((tier) => tierLabel(tier))).toEqual([
      '王者',
      '宗师',
      '大师',
      '钻石',
      '翡翠',
      '铂金',
      '黄金',
      '白银',
      '青铜',
      '黑铁',
      '未定级',
    ]);
  });

  it('覆盖 ALL 与 X+ 形式（按基础段位规则生成）', () => {
    expect(tierLabel('ALL')).toBe('全部段位');
    expect(tierLabel('PLATINUM+')).toBe('铂金+');
    expect(tierLabel('EMERALD+')).toBe('翡翠+');
    expect(tierLabel('DIAMOND+')).toBe('钻石+');
    expect(tierLabel('MASTER+')).toBe('大师+');
    expect(tierLabel('GRANDMASTER+')).toBe('宗师+');
    expect(tierLabel('CHALLENGER+')).toBe('王者+');
    expect(tierLabel('GOLD+')).toBe('黄金+');
    expect(tierLabel('UNRANKED+')).toBe('未定级+');
  });

  it('大小写不敏感、忽略首尾空白', () => {
    expect(tierLabel(' all ')).toBe('全部段位');
    expect(tierLabel(' platinum+ ')).toBe('铂金+');
    expect(tierLabel('Challenger')).toBe('王者');
    expect(tierLabel('\tGrandMaster+\n')).toBe('宗师+');
    expect(tierLabel('diamond')).toBe('钻石');
  });

  it('未知非空原样回退（trim 后），空 / 非法返回空串', () => {
    expect(tierLabel('Mythic')).toBe('Mythic');
    expect(tierLabel('  mythic  ')).toBe('mythic');
    expect(tierLabel('DIAMOND++')).toBe('DIAMOND++');
    expect(tierLabel('')).toBe('');
    expect(tierLabel('   ')).toBe('');
    expect(tierLabel(null)).toBe('');
    expect(tierLabel(undefined)).toBe('');
    expect(tierLabel({})).toBe('');
    expect(tierLabel(Number.NaN)).toBe('');
    expect(tierLabel(123)).toBe('123');
    // 原型链上的键不得被误判为已知段位
    expect(tierLabel('constructor')).toBe('constructor');
    expect(tierLabel('__proto__')).toBe('__proto__');
    expect(tierLabel('toString')).toBe('toString');
  });
});

describe('regionLabel：区域 code → 中文', () => {
  it('覆盖 availableRegions 全部 16 个区域', () => {
    expect(AVAILABLE_REGIONS.map((region) => regionLabel(region))).toEqual([
      '全球',
      '巴西服',
      '东欧服',
      '欧服',
      '日服',
      '韩服',
      '拉美北',
      '拉美南',
      '中东',
      '美服',
      '大洋洲',
      '俄罗斯',
      '新加坡服',
      '土耳其',
      '台服',
      '越南服',
    ]);
    expect(Object.fromEntries(AVAILABLE_REGIONS.map((region) => [region, regionLabel(region)]))).toEqual({
      global: '全球',
      kr: '韩服',
      na: '美服',
      euw: '欧服',
      eune: '东欧服',
      jp: '日服',
      tw: '台服',
      vn: '越南服',
      sg: '新加坡服',
      br: '巴西服',
      lan: '拉美北',
      las: '拉美南',
      me: '中东',
      oce: '大洋洲',
      ru: '俄罗斯',
      tr: '土耳其',
    });
  });

  it('大小写不敏感、忽略首尾空白', () => {
    expect(regionLabel(' KR ')).toBe('韩服');
    expect(regionLabel('Global')).toBe('全球');
    expect(regionLabel('euw')).toBe('欧服');
    expect(regionLabel('\teune\n')).toBe('东欧服');
  });

  it('未知非空原样回退，空 / 非法返回空串', () => {
    expect(regionLabel('sea')).toBe('sea');
    expect(regionLabel('  nowhere ')).toBe('nowhere');
    expect(regionLabel(' SEA ')).toBe('SEA');
    expect(regionLabel('')).toBe('');
    expect(regionLabel('  ')).toBe('');
    expect(regionLabel(null)).toBe('');
    expect(regionLabel(undefined)).toBe('');
    expect(regionLabel(42)).toBe('42');
    expect(regionLabel({})).toBe('');
    expect(regionLabel('toString')).toBe('toString');
    expect(regionLabel('__proto__')).toBe('__proto__');
  });
});

describe('windowLabel：时间窗 code → 中文', () => {
  it('24 / 48 / 72（字符串与数字均支持）', () => {
    expect(windowLabel('24')).toBe('近 1 天');
    expect(windowLabel('48')).toBe('近 2 天');
    expect(windowLabel('72')).toBe('近 3 天');
    expect(windowLabel(24)).toBe('近 1 天');
    expect(windowLabel(48)).toBe('近 2 天');
    expect(windowLabel(72)).toBe('近 3 天');
  });

  it('忽略首尾空白，未知原样，空 / 非法返回空串', () => {
    expect(windowLabel(' 24 ')).toBe('近 1 天');
    expect(windowLabel('12')).toBe('12');
    expect(windowLabel('')).toBe('');
    expect(windowLabel('   ')).toBe('');
    expect(windowLabel(null)).toBe('');
    expect(windowLabel(undefined)).toBe('');
    expect(windowLabel({})).toBe('');
    expect(windowLabel('constructor')).toBe('constructor');
  });
});

describe('itemCategoryLabel：装备类别 code → 中文', () => {
  it('8 个类别全量映射', () => {
    expect(itemCategoryLabel('core')).toBe('成装');
    expect(itemCategoryLabel('artifact')).toBe('神器');
    expect(itemCategoryLabel('radiant')).toBe('光明装备');
    expect(itemCategoryLabel('support')).toBe('辅助装备');
    expect(itemCategoryLabel('emblem')).toBe('纹章');
    expect(itemCategoryLabel('component')).toBe('基础装备');
    expect(itemCategoryLabel('synergy')).toBe('羁绊装备');
    expect(itemCategoryLabel('misc')).toBe('其他');
  });

  it('大小写不敏感、忽略首尾空白；未知原样；空 / 非法返回空串', () => {
    expect(itemCategoryLabel(' CORE ')).toBe('成装');
    expect(itemCategoryLabel('Support')).toBe('辅助装备');
    expect(itemCategoryLabel('weird')).toBe('weird');
    expect(itemCategoryLabel(' Mystery ')).toBe('Mystery');
    expect(itemCategoryLabel('')).toBe('');
    expect(itemCategoryLabel('  ')).toBe('');
    expect(itemCategoryLabel(null)).toBe('');
    expect(itemCategoryLabel(undefined)).toBe('');
    expect(itemCategoryLabel(123)).toBe('123');
    expect(itemCategoryLabel({})).toBe('');
    expect(itemCategoryLabel('__proto__')).toBe('__proto__');
  });
});

describe('rarityLabel：强化符文稀有度 code → 中文', () => {
  it('gold / silver / prismatic', () => {
    expect(rarityLabel('gold')).toBe('黄金');
    expect(rarityLabel('silver')).toBe('白银');
    expect(rarityLabel('prismatic')).toBe('棱彩');
  });

  it('大小写不敏感、忽略首尾空白；未知原样；空 / 非法返回空串', () => {
    expect(rarityLabel(' GOLD ')).toBe('黄金');
    expect(rarityLabel('Prismatic')).toBe('棱彩');
    expect(rarityLabel('Mythic')).toBe('Mythic');
    expect(rarityLabel(' mythic ')).toBe('mythic');
    expect(rarityLabel('')).toBe('');
    expect(rarityLabel('   ')).toBe('');
    expect(rarityLabel(null)).toBe('');
    expect(rarityLabel(undefined)).toBe('');
    expect(rarityLabel(123)).toBe('123');
    expect(rarityLabel({})).toBe('');
    expect(rarityLabel('toString')).toBe('toString');
  });
});
