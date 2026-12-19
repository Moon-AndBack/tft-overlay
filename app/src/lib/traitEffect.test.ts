import { describe, expect, it } from 'vitest';
import {
  buildTraitGuideTip,
  currentTraitLevel,
  isTraitActive,
  nextTraitLevel,
} from './traitEffect';

const PENTAKILL = {
  key: 'DA_Pentakill19',
  name: '五杀乐队',
  count: 5,
  style: 'silver',
  description: '成员获得物理加成和法术加成。\n\n处决低血量敌人。',
  levels: [
    { count: 3, description: '(3)15% %i:scaleAD%%i:scaleAP%，2个敌人' },
    { count: 5, description: '(5)35% %i:scaleAD%%i:scaleAP%，3个敌人' },
    { count: 7, description: '(7)40% %i:scaleAD%%i:scaleAP%，4个敌人' },
  ],
};

describe('isTraitActive', () => {
  it('已知且非空的档位样式视为已激活', () => {
    for (const style of ['bronze', 'silver', 'gold', 'prismatic', 'unique', 'GOLD', ' silver ']) {
      expect(isTraitActive({ style })).toBe(true);
    }
  });

  it('空样式、未知样式、缺失/脏数据返回 false', () => {
    expect(isTraitActive({ style: '' })).toBe(false);
    expect(isTraitActive({ style: '   ' })).toBe(false);
    expect(isTraitActive({ style: 'mystery' })).toBe(false);
    expect(isTraitActive({ style: undefined })).toBe(false);
    expect(isTraitActive({ style: null })).toBe(false);
    expect(isTraitActive({})).toBe(false);
    expect(isTraitActive(null)).toBe(false);
    expect(isTraitActive(undefined)).toBe(false);
  });
});

describe('currentTraitLevel / nextTraitLevel', () => {
  it('按 trait.count 匹配当前最大档与下一最小档', () => {
    expect(currentTraitLevel({ count: 5, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[1]);
    expect(nextTraitLevel({ count: 5, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[2]);

    expect(currentTraitLevel({ count: 4, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[0]);
    expect(nextTraitLevel({ count: 4, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[1]);

    // 恰好命中低档 / 最高档 / 超过最高档 / 低于最低档
    expect(currentTraitLevel({ count: 3, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[0]);
    expect(nextTraitLevel({ count: 3, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[1]);
    expect(currentTraitLevel({ count: 7, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[2]);
    expect(nextTraitLevel({ count: 7, levels: PENTAKILL.levels })).toBeNull();
    expect(currentTraitLevel({ count: 8, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[2]);
    expect(nextTraitLevel({ count: 8, levels: PENTAKILL.levels })).toBeNull();
    expect(currentTraitLevel({ count: 1, levels: PENTAKILL.levels })).toBeNull();
    expect(nextTraitLevel({ count: 1, levels: PENTAKILL.levels })).toEqual(PENTAKILL.levels[0]);
  });

  it('levels 缺失/非数组/空数组、入参为空时返回 null', () => {
    for (const trait of [
      { count: 2 },
      { count: 2, levels: [] },
      { count: 2, levels: null },
      { count: 2, levels: 'bad' },
      { count: 2, levels: { count: 2, description: 'x' } },
      null,
      undefined,
    ]) {
      expect(currentTraitLevel(trait)).toBeNull();
      expect(nextTraitLevel(trait)).toBeNull();
    }
  });

  it('脏档位跳过：非对象、缺 count、非有限 count；并列取首个', () => {
    const levels = [
      null,
      'str',
      { description: '缺 count' },
      { count: null, description: 'null count' },
      { count: 'abc', description: '非数字' },
      { count: 2, description: '第一档' },
      { count: 2, description: '重复档忽略' },
      { count: 4, description: 123 },
      { count: 7, description: ' 第三档 ' },
    ];
    expect(currentTraitLevel({ count: 4, levels })).toEqual({ count: 4, description: '123' });
    expect(nextTraitLevel({ count: 4, levels })).toEqual({ count: 7, description: ' 第三档 ' });
    expect(currentTraitLevel({ count: 2, levels })).toEqual({ count: 2, description: '第一档' });
    expect(nextTraitLevel({ count: 2, levels })).toEqual({ count: 4, description: '123' });
  });
});

describe('buildTraitGuideTip', () => {
  it('未激活时直接返回基础行（等价旧 tip），不追加简介/档位', () => {
    const inactive = { ...PENTAKILL, style: '' };
    expect(buildTraitGuideTip(inactive)).toBe('五杀乐队 · 5');
    expect(buildTraitGuideTip({ ...PENTAKILL, style: 'mystery' })).toBe('五杀乐队 · 5');
    expect(buildTraitGuideTip({ name: '法师', count: 4, style: 'unknown', description: '简介' })).toBe(
      '法师 · 4',
    );
  });

  it('旧快照缺 description/levels（或全为空）时退化为基础行', () => {
    expect(buildTraitGuideTip({ name: '法师', count: 4, style: 'gold' })).toBe('法师 · 黄金 · 4');
    expect(
      buildTraitGuideTip({ name: '法师', count: 4, style: 'gold', description: '', levels: [] }),
    ).toBe('法师 · 黄金 · 4');
    expect(
      buildTraitGuideTip({
        name: '法师',
        count: 4,
        style: 'gold',
        description: '   ',
        levels: 'bad',
      }),
    ).toBe('法师 · 黄金 · 4');
  });

  it('已激活 + 简介 + 当前/下一档：多行拼接并清洗 %i: 占位符', () => {
    expect(buildTraitGuideTip(PENTAKILL)).toBe(
      [
        '五杀乐队 · 白银 · 5',
        '成员获得物理加成和法术加成。\n\n处决低血量敌人。',
        '当前档位（5）：(5)35% （攻击力加成）（法强加成），3个敌人',
        '下一档（7）：(7)40% （攻击力加成）（法强加成），4个敌人',
      ].join('\n'),
    );
  });

  it('最高档只显示当前档位、不显示下一档；简介为空时省略简介行', () => {
    const top = { ...PENTAKILL, count: 7 };
    expect(buildTraitGuideTip(top)).toBe(
      [
        '五杀乐队 · 白银 · 7',
        '成员获得物理加成和法术加成。\n\n处决低血量敌人。',
        '当前档位（7）：(7)40% （攻击力加成）（法强加成），4个敌人',
      ].join('\n'),
    );

    const noDesc = { ...PENTAKILL, name: 'R&B', style: 'gold', description: '' };
    expect(buildTraitGuideTip(noDesc)).toBe(
      [
        'R&B · 黄金 · 5',
        '当前档位（5）：(5)35% （攻击力加成）（法强加成），3个敌人',
        '下一档（7）：(7)40% （攻击力加成）（法强加成），4个敌人',
      ].join('\n'),
    );

    // 当前人数低于最低档：无当前档位，仅追加下一档
    expect(buildTraitGuideTip({ ...noDesc, count: 2 })).toBe(
      ['R&B · 黄金 · 2', '下一档（3）：(3)15% （攻击力加成）（法强加成），2个敌人'].join('\n'),
    );
  });

  it('unique / EDM：levels 为空时只追加简介', () => {
    expect(
      buildTraitGuideTip({
        name: '合成器浪潮',
        count: 1,
        style: 'unique',
        description: '在35%生命值时获得护盾。',
        levels: [],
      }),
    ).toBe('合成器浪潮 · 独特 · 1\n在35%生命值时获得护盾。');
    expect(
      buildTraitGuideTip({
        name: '电子舞曲',
        count: 2,
        style: 'gold',
        description: '(2)【电子舞曲】技能更有力。',
      }),
    ).toBe('电子舞曲 · 黄金 · 2\n(2)【电子舞曲】技能更有力。');
  });

  it('v1.3 新增占位符在简介与档位中均清洗为中文括注', () => {
    const tip = buildTraitGuideTip({
      name: '编舞师',
      count: 3,
      style: 'silver',
      description: '友军获得 %i:scaleDR% 与 %i:scaleDA%。',
      levels: [
        { count: 2, description: '(2)6% %i:scaleDA%，%i:scaleSV%' },
        { count: 3, description: '(3)9% %i:scaleDA%，%i:scaleCritMult%，%i:scaleManaRegen%' },
        { count: 4, description: '(4)13% %i:scaleDA%' },
      ],
    });
    expect(tip).toBe(
      [
        '编舞师 · 白银 · 3',
        '友军获得 （伤害减免） 与 （伤害增幅）。',
        '当前档位（3）：(3)9% （伤害增幅），（暴击伤害），（法力回复）',
        '下一档（4）：(4)13% （伤害增幅）',
      ].join('\n'),
    );
  });

  it('countText 只覆盖基础行展示，档位仍按 trait.count 计算；传空串时不显示数量', () => {
    expect(buildTraitGuideTip({ ...PENTAKILL, count: 4 }, '4/6')).toBe(
      [
        '五杀乐队 · 白银 · 4/6',
        '成员获得物理加成和法术加成。\n\n处决低血量敌人。',
        '当前档位（3）：(3)15% （攻击力加成）（法强加成），2个敌人',
        '下一档（5）：(5)35% （攻击力加成）（法强加成），3个敌人',
      ].join('\n'),
    );
    expect(buildTraitGuideTip(PENTAKILL, '')).toBe(
      [
        '五杀乐队 · 白银',
        '成员获得物理加成和法术加成。\n\n处决低血量敌人。',
        '当前档位（5）：(5)35% （攻击力加成）（法强加成），3个敌人',
        '下一档（7）：(7)40% （攻击力加成）（法强加成），4个敌人',
      ].join('\n'),
    );
    expect(buildTraitGuideTip({ name: '法师', count: 4, style: 'gold' }, 0)).toBe(
      '法师 · 黄金 · 0',
    );
    expect(buildTraitGuideTip({ name: '法师', count: 4, style: 'gold' }, null)).toBe(
      '法师 · 黄金 · 4',
    );
  });

  it('清洗后为空的档位描述不产生空行；全空简介/占位符退化为非空行', () => {
    const tip = buildTraitGuideTip({
      name: '测试羁绊',
      count: 2,
      style: 'bronze',
      description: '%i:unknown%',
      levels: [
        { count: 2, description: '%i:unknown%' },
        { count: 4, description: ' %i:scaleDA% ' },
      ],
    });
    expect(tip).toBe('测试羁绊 · 青铜 · 2\n下一档（4）：（伤害增幅）');
    expect(
      buildTraitGuideTip({
        name: '测试羁绊',
        count: 2,
        style: 'bronze',
        description: '%i:unknown%',
        levels: [{ count: 2, description: '   ' }],
      }),
    ).toBe('测试羁绊 · 青铜 · 2');
  });

  it('空/脏入参与缺失名称回退为“未知羁绊”', () => {
    expect(buildTraitGuideTip(null)).toBe('未知羁绊 · 0');
    expect(buildTraitGuideTip(undefined)).toBe('未知羁绊 · 0');
    expect(buildTraitGuideTip({ name: '', count: 0, style: '' })).toBe('未知羁绊 · 0');
    expect(buildTraitGuideTip({ name: '', count: 0, style: '' }, '')).toBe('未知羁绊');
    expect(buildTraitGuideTip({ name: '法师', count: 2.6, style: '' })).toBe('法师 · 3');
  });
});
