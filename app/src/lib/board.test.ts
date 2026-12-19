import { describe, expect, it, vi } from 'vitest';
import { BOARD_FALLBACK_NO_POSITIONING, BOARD_FALLBACK_NO_SAMPLES, buildBoardModel } from './board';

function makeUnit(key: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    key,
    name: `英雄${key}`,
    imageUrl: `https://img/${key}.png`,
    cost: 2,
    items: [],
    star: 1,
    role: 'other',
    isCore: false,
    priority: null,
    unlock: [],
    ...overrides,
  };
}

function makeComp(units: Record<string, unknown>[] = [], flexUnits: Record<string, unknown>[] = []): Record<string, unknown> {
  return {
    id: 'c1',
    name: '测试阵容',
    units,
    flexUnits,
    traits: [],
    stats: {},
    tier: 'S',
    rank: 1,
    cost: 0,
    level: null,
    isReroll: false,
    difficulty: null,
    teamCode: '',
  };
}

function makePu(championKey: string, cell: unknown, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    championKey,
    name: `站位${championKey}`,
    cell,
    concentration: 0.5,
    sampleN: 10,
    cost: 0,
    unlock: [],
    ...overrides,
  };
}

function makePos(units: unknown[], overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { available: true, columns: 7, rows: 4, units, ...overrides };
}

describe('buildBoardModel 降级', () => {
  it('无 positioning 返回“暂无站位数据”', () => {
    for (const pos of [null, undefined, 'bad']) {
      const m = buildBoardModel(makeComp(), pos);
      expect(m.available).toBe(false);
      expect(m.fallbackKind).toBe('no-positioning');
      expect(m.fallbackText).toBe(BOARD_FALLBACK_NO_POSITIONING);
      expect(m.fallbackText).toBe('暂无站位数据');
      expect(m.boardRows).toEqual([]);
      expect(m.notes).toEqual([]);
      expect(m.columns).toBe(7);
      expect(m.rows).toBe(4);
      expect(m.columnsLabel).toBe('7 列 × 4 行');
      expect(m.ignoredCount).toBe(0);
      expect(m.hasUnlockCells).toBe(false);
      expect(m.rowOrder).toBe('front_to_back');
    }
  });

  it('available=false 或 units 为空返回无样本降级（不统计 ignored）', () => {
    const mFalse = buildBoardModel(makeComp(), makePos([makePu('A', 0)], { available: false }));
    expect(mFalse.available).toBe(false);
    expect(mFalse.fallbackKind).toBe('no-samples');
    expect(mFalse.fallbackText).toBe(BOARD_FALLBACK_NO_SAMPLES);
    expect(mFalse.boardRows).toEqual([]);
    expect(mFalse.ignoredCount).toBe(0);

    const mEmpty = buildBoardModel(makeComp(), makePos([]));
    expect(mEmpty.available).toBe(false);
    expect(mEmpty.fallbackKind).toBe('no-samples');
    expect(mEmpty.fallbackText).toBe(BOARD_FALLBACK_NO_SAMPLES);

    const mNoUnits = buildBoardModel(makeComp(), { available: true, columns: 7, rows: 4 });
    expect(mNoUnits.fallbackKind).toBe('no-samples');
  });

  it('全部样本越界/重复时降级并追加忽略提示', () => {
    const m = buildBoardModel(makeComp(), makePos([makePu('A', 28), makePu('A', 1.5), makePu('A', 28)]));
    expect(m.available).toBe(false);
    expect(m.fallbackKind).toBe('all-ignored');
    expect(m.fallbackText).toBe(BOARD_FALLBACK_NO_SAMPLES + '（已忽略 3 条越界或重复的站位数据）');
    expect(m.ignoredCount).toBe(3);
    expect(m.boardRows).toEqual([]);
    expect(m.notes).toEqual([]);
  });
});

describe('buildBoardModel 布局与行序', () => {
  it('7×4 行优先布局、单位匹配（含 flexUnits）与字段', () => {
    const comp = makeComp([makeUnit('A', { cost: 2, star: 2, isCore: true })], [makeUnit('F', { cost: 3 })]);
    const m = buildBoardModel(comp, makePos([makePu('A', 0), makePu('F', 27)]));
    expect(m.available).toBe(true);
    expect(m.columns).toBe(7);
    expect(m.rows).toBe(4);
    expect(m.columnsLabel).toBe('7 列 × 4 行');
    expect(m.rowOrder).toBe('front_to_back');
    expect(m.fallbackKind).toBeNull();
    expect(m.fallbackText).toBeNull();
    expect(m.boardRows).toHaveLength(4);
    expect(m.boardRows.map((r) => [r.rowIndex, r.displayIndex, r.label, r.isFront, r.isBack, r.isOffset])).toEqual([
      [0, 0, '前排', true, false, false],
      [1, 1, '中排', false, false, true],
      [2, 2, '中排', false, false, false],
      [3, 3, '后排', false, true, true],
    ]);
    expect(m.boardRows.every((r) => r.cells.length === 7)).toBe(true);
    expect(m.boardRows[0].cells.map((c) => c.cellIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(m.boardRows[3].cells.map((c) => c.cellIndex)).toEqual([21, 22, 23, 24, 25, 26, 27]);

    const cell0 = m.boardRows[0].cells[0].unit;
    expect(cell0?.name).toBe('站位A');
    expect(cell0?.key).toBe('A');
    expect(cell0?.imageUrl).toBe('https://img/A.png');
    expect(cell0?.costClass).toBe('cost-2');
    expect(cell0?.star).toBe(2);
    expect(cell0?.isCore).toBe(true);
    expect(cell0?.concentration).toBe(0.5);
    expect(cell0?.sampleN).toBe(10);
    expect(m.boardRows[0].cells[1].unit).toBeNull();

    const cell27 = m.boardRows[3].cells[6].unit;
    expect(cell27?.key).toBe('F');
    expect(cell27?.costClass).toBe('cost-3');
    expect(cell27?.name).toBe('站位F');
  });

  it('自定义 columns/rows 时按 row=floor(cell/cols) 行优先解析', () => {
    const comp = makeComp([makeUnit('A')]);
    const m = buildBoardModel(comp, makePos([makePu('A', 6)], { columns: 5, rows: 3 }));
    expect(m.columns).toBe(5);
    expect(m.rows).toBe(3);
    expect(m.columnsLabel).toBe('5 列 × 3 行');
    expect(m.boardRows).toHaveLength(3);
    expect(m.boardRows[1].cells.map((c) => c.cellIndex)).toEqual([5, 6, 7, 8, 9]);
    expect(m.boardRows[1].cells[1].unit?.key).toBe('A');

    const mLast = buildBoardModel(comp, makePos([makePu('A', 14)], { columns: 5, rows: 3 }));
    expect(mLast.available).toBe(true);
    expect(mLast.boardRows[2].cells[4].unit?.key).toBe('A');
  });

  it('越界 / 负数 / 非整数 / 非对象 / 重复 cell 忽略并计数，先到先得', () => {
    const units = [
      makePu('A', 28),
      makePu('A', -1),
      makePu('A', 1.5),
      makePu('A', 'abc'),
      null,
      makePu('A', 3),
      makePu('B', 3),
      makePu('B', 1),
    ];
    const m = buildBoardModel(makeComp([makeUnit('A'), makeUnit('B')]), makePos(units));
    expect(m.available).toBe(true);
    expect(m.ignoredCount).toBe(6);
    expect(m.boardRows[0].cells[3].unit?.key).toBe('A');
    expect(m.boardRows[0].cells[1].unit?.key).toBe('B');
    expect(m.notes).toEqual([
      { text: '前排在上 · 后排在下', tone: 'normal' },
      { text: '金框 = 核心棋子', tone: 'normal' },
      { text: '已忽略 6 条越界或重复的站位数据', tone: 'warn' },
    ]);
  });

  it('back_to_front 翻转行顺序，offset 始终按显示顺序第 2、4 排', () => {
    const m = buildBoardModel(
      makeComp([makeUnit('A')]),
      makePos([makePu('A', 0), makePu('A', 21)], { displayRowOrder: 'back_to_front' }),
    );
    expect(m.rowOrder).toBe('back_to_front');
    expect(m.boardRows.map((r) => [r.rowIndex, r.displayIndex, r.label, r.isOffset, r.isFront, r.isBack])).toEqual([
      [3, 0, '后排', false, false, true],
      [2, 1, '中排', true, false, false],
      [1, 2, '中排', false, false, false],
      [0, 3, '前排', true, true, false],
    ]);
    expect(m.boardRows[0].cells[0].cellIndex).toBe(21);
    expect(m.boardRows[0].cells[0].unit?.key).toBe('A');
    expect(m.boardRows[3].cells[0].cellIndex).toBe(0);
    expect(m.notes[0]).toEqual({ text: '后排在上 · 前排在下', tone: 'normal' });

    const mDefault = buildBoardModel(makeComp(), makePos([makePu('A', 0)], { displayRowOrder: 'sideways' }));
    expect(mDefault.rowOrder).toBe('front_to_back');
    expect(mDefault.notes[0].text).toBe('前排在上 · 后排在下');

    const mSix = buildBoardModel(makeComp(), makePos([makePu('A', 0)], { rows: 6 }));
    expect(mSix.boardRows.map((r) => r.isOffset)).toEqual([false, true, false, true, false, true]);
  });

  it('columns/rows 归一化（默认 7/4，上限 12/8，下限非法回默认）', () => {
    const cases: [unknown, unknown, number, number][] = [
      [0, 0, 7, 4],
      [-5, -1, 7, 4],
      [20, 20, 12, 8],
      [7.9, 4.8, 7, 4],
      ['5', '3', 5, 3],
      ['abc', null, 7, 4],
      [1, 1, 1, 1],
    ];
    for (const [columns, rows, expectedCols, expectedRows] of cases) {
      const m = buildBoardModel(makeComp(), makePos([], { columns, rows }));
      expect(m.columns).toBe(expectedCols);
      expect(m.rows).toBe(expectedRows);
      expect(m.columnsLabel).toBe(`${expectedCols} 列 × ${expectedRows} 行`);
    }
    const big = buildBoardModel(makeComp([makeUnit('A')]), makePos([makePu('A', 95)], { columns: 20, rows: 20 }));
    expect(big.columns).toBe(12);
    expect(big.rows).toBe(8);
    expect(big.boardRows).toHaveLength(8);
    expect(big.boardRows[7].cells[11].cellIndex).toBe(95);
    expect(big.boardRows[7].cells[11].unit?.key).toBe('A');

    const single = buildBoardModel(makeComp(), makePos([makePu('A', 0)], { columns: 3, rows: 1 }));
    expect(single.boardRows).toHaveLength(1);
    expect(single.boardRows[0].label).toBe('前排');
    expect(single.boardRows[0].isFront).toBe(true);
    expect(single.boardRows[0].isBack).toBe(false);
    expect(single.boardRows[0].isOffset).toBe(false);
  });
});

describe('buildBoardModel 费用 / 解锁 / 提示', () => {
  it('费用与解锁优先级：站位优先，显式 [] 不回退，缺失回退单位再回退 lookup', () => {
    const comp = makeComp([
      makeUnit('A', { cost: 3, star: 2.9, isCore: true, unlock: ['单位解锁'], name: '单位A', imageUrl: 'https://unit/a.png' }),
      makeUnit('B', { cost: 2, star: 0, unlock: ['单位B解锁'], name: '单位B' }),
      makeUnit('C', { cost: 2, star: 9, unlock: ['单位C解锁'] }),
    ]);
    const pos = makePos([
      makePu('A', 0, { name: '', cost: 5, unlock: ['站位解锁A'], concentration: 0.456, sampleN: 1234 }),
      makePu('B', 1, { name: '', cost: 0, unlock: [] }),
      makePu('C', 2, { name: '', unlock: undefined }),
      makePu('D', 3, { name: '', cost: 0, unlock: undefined }),
      makePu('E', 4, { name: '站位E', cost: 6, unlock: undefined }),
    ]);
    const lookup = vi.fn((key: string) => {
      if (key === 'D') {
        return { name: '缓存D', imageUrl: 'https://cache/d.png', cost: 4, star: 3, isCore: true, unlock: ['缓存D解锁'] };
      }
      if (key === 'E') return { cost: 7, unlock: ['缓存E解锁'] };
      return null;
    });
    const m = buildBoardModel(comp, pos, lookup);
    const row = m.boardRows[0].cells;

    const c0 = row[0].unit!;
    expect(c0.name).toBe('单位A');
    expect(c0.costClass).toBe('cost-5');
    expect(c0.unlock).toEqual(['站位解锁A']);
    expect(c0.unlockText).toBe('站位解锁A');
    expect(c0.star).toBe(2);
    expect(c0.isCore).toBe(true);
    expect(c0.title).toBe('单位A · 核心 · 集中度 46% · 样本 1,234 · 解锁：站位解锁A');
    expect(c0.concentration).toBe(0.456);
    expect(c0.sampleN).toBe(1234);

    const c1 = row[1].unit!;
    expect(c1.name).toBe('单位B');
    expect(c1.costClass).toBe('cost-2');
    expect(c1.unlock).toEqual([]);
    expect(c1.unlockText).toBe('');
    expect(c1.star).toBe(1);
    expect(c1.title).toBe('单位B · 集中度 50% · 样本 10');

    const c2 = row[2].unit!;
    expect(c2.unlock).toEqual(['单位C解锁']);
    expect(c2.star).toBe(3);

    const c3 = row[3].unit!;
    expect(c3.name).toBe('缓存D');
    expect(c3.imageUrl).toBe('https://cache/d.png');
    expect(c3.costClass).toBe('cost-4');
    expect(c3.star).toBe(3);
    expect(c3.isCore).toBe(true);
    expect(c3.unlock).toEqual(['缓存D解锁']);

    const c4 = row[4].unit!;
    expect(c4.name).toBe('站位E');
    expect(c4.costClass).toBe('cost-7');
    expect(c4.unlock).toEqual(['缓存E解锁']);
    expect(c4.star).toBe(1);
    expect(c4.isCore).toBe(false);
    expect(lookup).toHaveBeenCalledWith('D');
    expect(lookup).toHaveBeenCalledWith('E');
  });

  it('解锁备注仅在有解锁单位时出现；空 name 回退未知；lookup 抛错容错', () => {
    const plain = buildBoardModel(makeComp([makeUnit('A')]), makePos([makePu('A', 0)]));
    expect(plain.hasUnlockCells).toBe(false);
    expect(plain.notes.map((n) => n.text)).toEqual(['前排在上 · 后排在下', '金框 = 核心棋子']);

    const withUnlock = buildBoardModel(
      makeComp([makeUnit('A', { unlock: ['需解锁'] })]),
      makePos([makePu('A', 0, { unlock: undefined })]),
    );
    expect(withUnlock.hasUnlockCells).toBe(true);
    expect(withUnlock.notes.map((n) => n.text)).toEqual([
      '前排在上 · 后排在下',
      '金框 = 核心棋子',
      '「解」= 需解锁（悬停查看条件）',
    ]);

    const viaLookup = buildBoardModel(
      makeComp(),
      makePos([makePu('Z', 0, { unlock: undefined })]),
      (key) => (key === 'Z' ? { unlock: ['缓存解锁'] } : null),
    );
    expect(viaLookup.hasUnlockCells).toBe(true);
    expect(viaLookup.notes[2].text).toBe('「解」= 需解锁（悬停查看条件）');

    const unknownName = buildBoardModel(makeComp(), makePos([makePu('Q', 0, { name: '' })]));
    expect(unknownName.boardRows[0].cells[0].unit?.name).toBe('未知');

    const throwing = buildBoardModel(makeComp(), makePos([makePu('A', 0)]), () => {
      throw new Error('boom');
    });
    expect(throwing.available).toBe(true);
  });

  it('comp 为 null / 站位数字字符串 cell 仍可用 lookup 构建，缺失浓度/样本显示 —', () => {
    const m = buildBoardModel(
      null,
      makePos([
        { championKey: 'K', cell: '5', concentration: undefined, sampleN: undefined, cost: undefined, unlock: undefined },
      ]),
      (key) => (key === 'K' ? { name: '缓存K', imageUrl: 'https://k.png', cost: 3, unlock: [] } : null),
    );
    expect(m.available).toBe(true);
    const u = m.boardRows[0].cells[5].unit!;
    expect(u.name).toBe('缓存K');
    expect(u.imageUrl).toBe('https://k.png');
    expect(u.costClass).toBe('cost-3');
    expect(u.title).toBe('缓存K · 集中度 — · 样本 —');
    expect(u.star).toBe(1);
    expect(u.isCore).toBe(false);
  });
});
