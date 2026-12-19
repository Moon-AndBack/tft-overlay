import { describe, expect, it } from 'vitest';
import type { Comp, FavoriteEntry } from '../../types';
import {
  MAX_COMPARE_PICK,
  buildCompareModel,
  compareStatRows,
  compareTraitKey,
  compareUnitKey,
  getCompareCandidates,
  resolveCompareSelection,
  toggleComparePick,
} from './compareLogic';
import { makeComp, makeEntry, makeStats, makeTrait, makeUnit } from './__tests__/fixtures';

function idComp(id: string, extra: Partial<Comp> = {}): Comp {
  return makeComp({ id, name: `阵容${id}`, ...extra });
}

describe('compareTraitKey / compareUnitKey', () => {
  it('key 优先、缺失回退 name，脏数据返回空串', () => {
    expect(compareTraitKey(makeTrait({ key: 'K', name: '名' }))).toBe('K');
    expect(compareTraitKey(makeTrait({ key: '', name: '名' }))).toBe('名');
    expect(compareTraitKey(null)).toBe('');
    expect(compareTraitKey('x')).toBe('');
    expect(compareUnitKey(makeUnit({ key: 'U', name: '英雄' }))).toBe('U');
    expect(compareUnitKey(makeUnit({ key: '', name: '英雄' }))).toBe('英雄');
    expect(compareUnitKey(undefined)).toBe('');
  });
});

describe('getCompareCandidates', () => {
  it('收藏在前、对比篮去重追加纯对比项，并标记来源', () => {
    const a = idComp('A');
    const b = idComp('B');
    const c = idComp('C');
    const entries: FavoriteEntry[] = [makeEntry(a, 't-a'), makeEntry(b, '')];
    const candidates = getCompareCandidates(entries, [b, c, { ...c, id: '' }, null]);

    expect(candidates.map((item) => item.comp.id)).toEqual(['A', 'B', 'C']);
    expect(candidates[0]).toEqual({ comp: a, savedAt: 't-a', favorite: true, inBasket: false });
    expect(candidates[1]).toEqual({ comp: b, savedAt: null, favorite: true, inBasket: true });
    expect(candidates[2]).toEqual({ comp: c, savedAt: null, favorite: false, inBasket: true });
  });

  it('空/非数组输入与无效收藏条目容错', () => {
    expect(getCompareCandidates(null, undefined)).toEqual([]);
    const badEntries: unknown = [
      null,
      { comp: null, savedAt: 'x' },
      { comp: { id: '' }, savedAt: 'x' },
      makeEntry(idComp('OK'), 'saved'),
    ];
    const candidates = getCompareCandidates(badEntries, [null]);
    expect(candidates.map((item) => item.comp.id)).toEqual(['OK']);
    expect(candidates[0].savedAt).toBe('saved');
  });
});

describe('resolveCompareSelection', () => {
  const a = idComp('A');
  const b = idComp('B');
  const c = idComp('C');
  const d = idComp('D');
  const candidates = getCompareCandidates(
    [makeEntry(a), makeEntry(b), makeEntry(c), makeEntry(d)],
    [],
  );

  it('首次进入（null）：优先选对比篮中的有效项，去重且最多 3 个', () => {
    expect(resolveCompareSelection(null, candidates, ['D', 'X', 'D', 'B', 'C', 'A'])).toEqual([
      'D',
      'B',
      'C',
    ]);
    expect(MAX_COMPARE_PICK).toBe(3);
  });

  it('首次进入：对比篮为空或全部无效时默认候选前 3（不足 3 取全部）', () => {
    expect(resolveCompareSelection(null, candidates, [])).toEqual(['A', 'B', 'C']);
    expect(resolveCompareSelection(null, candidates, ['NO', ''])).toEqual(['A', 'B', 'C']);
    expect(resolveCompareSelection(undefined, candidates.slice(0, 2), ['X'])).toEqual(['A', 'B']);
  });

  it('后续进入：过滤失效项并截断到 3；空数组保持为空不再默认补选', () => {
    expect(resolveCompareSelection(['B', 'GONE', 'A', 'D'], candidates, ['A', 'B', 'C', 'D'])).toEqual([
      'B',
      'A',
      'D',
    ]);
    expect(resolveCompareSelection(['A', 'B', 'C', 'D'], candidates, [])).toEqual(['A', 'B', 'C']);
    expect(resolveCompareSelection([], candidates, ['A', 'B'])).toEqual([]);
    expect(resolveCompareSelection(['A', null, 'B'], candidates, [])).toEqual(['A', 'B']);
  });
});

describe('toggleComparePick', () => {
  it('已选移除、未选追加、满 3 拒绝并返回 rejectedFull', () => {
    expect(toggleComparePick(['A', 'B'], 'A')).toEqual({ selection: ['B'], rejectedFull: false });
    expect(toggleComparePick(['A', 'B'], 'C')).toEqual({
      selection: ['A', 'B', 'C'],
      rejectedFull: false,
    });
    expect(toggleComparePick(['A', 'B', 'C'], 'D')).toEqual({
      selection: ['A', 'B', 'C'],
      rejectedFull: true,
    });
    // 已选中的可以移除（不受满员限制）
    expect(toggleComparePick(['A', 'B', 'C'], 'B')).toEqual({
      selection: ['A', 'C'],
      rejectedFull: false,
    });
    expect(toggleComparePick(null, 'A')).toEqual({ selection: ['A'], rejectedFull: false });
    expect(toggleComparePick(['A'], '')).toEqual({ selection: ['A'], rejectedFull: false });
    expect(toggleComparePick(['A'], null)).toEqual({ selection: ['A'], rejectedFull: false });
  });
});

describe('buildCompareModel', () => {
  it('2 个阵容：共同羁绊（计数相同不显示 a/b，不同显示 a/b）、独有羁绊与共同主力', () => {
    const c1 = makeComp({
      id: 'A',
      traits: [
        makeTrait({ key: 'T_SHARE_SAME', name: '同数', count: 4 }),
        makeTrait({ key: 'T_SHARE_DIFF', name: '异数', count: 4 }),
        makeTrait({ key: 'T_ONLY_A', name: '甲独有', count: 2 }),
        makeTrait({ key: '', name: '按名匹配', count: 3 }),
      ],
      units: [makeUnit({ key: 'U1', name: '英雄一' }), makeUnit({ key: 'U2', name: '英雄二' })],
    });
    const c2 = makeComp({
      id: 'B',
      traits: [
        makeTrait({ key: 'T_SHARE_SAME', name: '同数', count: 4 }),
        makeTrait({ key: 'T_SHARE_DIFF', name: '异数', count: 2 }),
        makeTrait({ key: 'T_ONLY_B', name: '乙独有', count: 6 }),
        makeTrait({ key: '', name: '按名匹配', count: 3 }),
      ],
      units: [makeUnit({ key: 'U2', name: '英雄二' }), makeUnit({ key: 'U3', name: '英雄三' })],
    });

    const model = buildCompareModel([c1, c2]);
    expect(model.common.map((item) => [item.trait.name, item.countText])).toEqual([
      ['同数', undefined],
      ['异数', '4/2'],
      ['按名匹配', undefined],
    ]);
    expect(model.uniques[0].map((t) => t.name)).toEqual(['甲独有']);
    expect(model.uniques[1].map((t) => t.name)).toEqual(['乙独有']);
    expect(model.partials).toEqual([[], []]);
    expect(Array.from(model.sharedHeroes)).toEqual(['U2']);
  });

  it('3 个阵容：部分共有（2/3）只出现在包含它的阵容 partials，不进独有；共同主力为三者交集', () => {
    const c1 = makeComp({
      id: 'A',
      traits: [
        makeTrait({ key: 'ALL', count: 4 }),
        makeTrait({ key: 'AB', count: 2 }),
        makeTrait({ key: 'A_ONLY', count: 1 }),
      ],
      units: [makeUnit({ key: 'U1' }), makeUnit({ key: 'U2' }), makeUnit({ key: 'U4' })],
    });
    const c2 = makeComp({
      id: 'B',
      traits: [
        makeTrait({ key: 'ALL', count: 4 }),
        makeTrait({ key: 'AB', count: 6 }),
        makeTrait({ key: 'BC', count: 5 }),
        makeTrait({ key: 'B_ONLY', count: 1 }),
      ],
      units: [makeUnit({ key: 'U1' }), makeUnit({ key: 'U2' })],
    });
    const c3 = makeComp({
      id: 'C',
      traits: [
        makeTrait({ key: 'ALL', count: 2 }),
        makeTrait({ key: 'BC', count: 3 }),
        makeTrait({ key: 'C_ONLY', count: 1 }),
      ],
      units: [makeUnit({ key: 'U1' }), makeUnit({ key: 'U3' })],
    });

    const model = buildCompareModel([c1, c2, c3]);
    expect(model.common.map((item) => [item.trait.key, item.countText])).toEqual([
      ['ALL', '4/4/2'],
    ]);
    expect(model.uniques[0].map((t) => t.key)).toEqual(['A_ONLY']);
    expect(model.uniques[1].map((t) => t.key)).toEqual(['B_ONLY']);
    // 旧算法：独有 = 其他阵容都没有；部分共有含 ≥2 且 < 全部拥有的羁绊（AB / BC 为 2/3）
    expect(model.uniques[0].map((t) => t.key)).toEqual(['A_ONLY']);
    expect(model.uniques[1].map((t) => t.key)).toEqual(['B_ONLY']);
    expect(model.uniques[2].map((t) => t.key)).toEqual(['C_ONLY']);
    expect(model.partials[0].map((t) => t.key)).toEqual(['AB']);
    expect(model.partials[1].map((t) => t.key)).toEqual(['AB', 'BC']);
    expect(model.partials[2].map((t) => t.key)).toEqual(['BC']);
    expect(Array.from(model.sharedHeroes)).toEqual(['U1']);
  });

  it('同一阵容重复羁绊只取首个；无共同羁绊/无共同主力返回空；脏数据不崩溃', () => {
    const c1 = makeComp({
      traits: [makeTrait({ key: 'DUP', count: 2 }), makeTrait({ key: 'DUP', count: 9 })],
      units: [makeUnit({ key: '', name: '' })],
    });
    const c2 = makeComp({ traits: [], units: [] });
    const model = buildCompareModel([c1, c2]);
    expect(model.common).toEqual([]);
    expect(model.uniques.map((list) => list.map((t) => t.count))).toEqual([[2], []]);
    expect(model.sharedHeroes.size).toBe(0);
    expect(buildCompareModel(null)).toEqual({
      common: [],
      uniques: [],
      partials: [],
      sharedHeroes: new Set(),
    });
  });
});

describe('compareStatRows', () => {
  it('与旧 compareTableHtml 数值行文本一致', () => {
    const rows = compareStatRows(makeComp({ cost: 23.6, level: 9, isReroll: false }));
    expect(rows).toEqual([
      { label: '平均名次', value: '4.12' },
      { label: '前四率', value: '52.00%' },
      { label: '吃鸡率', value: '15.00%' },
      { label: '选取率', value: '8.00%' },
      { label: '场次', value: '1,234' },
      { label: '费用', value: '24' },
      { label: '等级', value: '9' },
      { label: '类型', value: '运营' },
    ]);
  });

  it('重抽 / 缺等级 / 缺统计 / 0 场容错', () => {
    const rows = compareStatRows(
      makeComp({
        stats: makeStats({ avgPlacement: 0, top4Rate: 0, winRate: 0, pickRate: 0, count: 0 }),
        cost: 0,
        level: null,
        isReroll: true,
      }),
    );
    expect(rows.map((row) => row.value)).toEqual(['0.00', '0.00%', '0.00%', '0.00%', '0', '0', '—', '重抽']);
    const empty = compareStatRows({});
    expect(empty.map((row) => row.value)).toEqual(['—', '—', '—', '—', '—', '0', '—', '运营']);
    expect(compareStatRows(null).map((row) => row.value)).toEqual(['—', '—', '—', '—', '—', '0', '—', '运营']);
  });
});
