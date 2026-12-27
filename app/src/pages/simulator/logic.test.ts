import { describe, expect, it, beforeEach } from 'vitest';
import {
  addItemToUnit,
  boardUnitCount,
  createEmptyBoard,
  createEmptyState,
  createSimItem,
  COST_FILTER_MAX,
  COST_FILTER_OPTIONS,
  COST_FILTER_PLUS,
  cycleUnitStar,
  filterChampionsByCost,
  filterItemsByCategory,
  importFromComp,
  ITEM_FILTER_OPTIONS,
  MAX_ITEMS,
  moveOrSwap,
  normalizeCostFilter,
  normalizeItemCategory,
  normalizeItemFilter,
  parseState,
  placeUnit,
  removeItemFromUnit,
  removeUnit,
  resetUidSeqForTest,
  resolvePlanById,
  serializeState,
  toggleCostFilter,
  toggleItemFilter,
} from './logic';

describe('simulator logic', () => {
  beforeEach(() => {
    resetUidSeqForTest(1);
  });

  it('createEmptyBoard: 默认 7x4 全空', () => {
    const board = createEmptyBoard();
    expect(board.cols).toBe(7);
    expect(board.rows).toBe(4);
    expect(board.cells).toHaveLength(28);
    expect(board.cells.every((c) => c === null)).toBe(true);
    expect(boardUnitCount(board)).toBe(0);
  });

  it('placeUnit / removeUnit: 放置与移除', () => {
    const board = createEmptyBoard();
    const unit = {
      uid: 'u-x',
      key: 'Ahri',
      name: '阿狸',
      imageUrl: '',
      cost: 4,
      star: 2,
      items: [],
    };
    const b1 = placeUnit(board, 0, unit);
    expect(b1.cells[0]?.key).toBe('Ahri');
    expect(boardUnitCount(b1)).toBe(1);
    // original unchanged
    expect(board.cells[0]).toBeNull();
    const b2 = removeUnit(b1, 0);
    expect(b2.cells[0]).toBeNull();
  });

  it('moveOrSwap: 移动到空格', () => {
    const board = createEmptyBoard();
    const a = { uid: 'a', key: 'A', name: 'A', imageUrl: '', cost: 1, star: 1, items: [] };
    const b1 = placeUnit(board, 0, a);
    const b2 = moveOrSwap(b1, 0, 5);
    expect(b2.cells[0]).toBeNull();
    expect(b2.cells[5]?.key).toBe('A');
  });

  it('moveOrSwap: 与目标棋子交换位置', () => {
    const board = createEmptyBoard();
    const a = { uid: 'a', key: 'A', name: 'A', imageUrl: '', cost: 1, star: 1, items: [] };
    const b = { uid: 'b', key: 'B', name: 'B', imageUrl: '', cost: 2, star: 1, items: [] };
    let b1 = placeUnit(board, 0, a);
    b1 = placeUnit(b1, 1, b);
    const b2 = moveOrSwap(b1, 0, 1);
    expect(b2.cells[0]?.key).toBe('B');
    expect(b2.cells[1]?.key).toBe('A');
  });

  it('moveOrSwap: 越界或同格不变', () => {
    const board = createEmptyBoard();
    const a = { uid: 'a', key: 'A', name: 'A', imageUrl: '', cost: 1, star: 1, items: [] };
    const b1 = placeUnit(board, 0, a);
    expect(moveOrSwap(b1, 0, 0)).toBe(b1);
    expect(moveOrSwap(b1, 0, 99)).toBe(b1);
    expect(moveOrSwap(b1, 5, 0)).toBe(b1); // from empty
  });

  it('addItemToUnit: 最多 3 件，超出阻止', () => {
    const board = createEmptyBoard();
    const a = { uid: 'a', key: 'A', name: 'A', imageUrl: '', cost: 1, star: 1, items: [] };
    const b1 = placeUnit(board, 2, a);
    const item = createSimItem({ key: 'i1', name: '剑', imageUrl: '' });
    let cur = b1;
    for (let i = 0; i < MAX_ITEMS; i += 1) {
      const r = addItemToUnit(cur, 2, { ...item, key: `i${i + 1}` });
      expect(r.ok).toBe(true);
      cur = r.board;
    }
    expect(cur.cells[2]?.items).toHaveLength(3);
    const r4 = addItemToUnit(cur, 2, { ...item, key: 'i4' });
    expect(r4.ok).toBe(false);
    expect(r4.reason).toBe('max_items');
    expect(r4.board).toBe(cur);
  });

  it('addItemToUnit: 空格/越界失败', () => {
    const board = createEmptyBoard();
    const item = createSimItem({ key: 'i1', name: '剑', imageUrl: '' });
    expect(addItemToUnit(board, 0, item).reason).toBe('no_unit');
    expect(addItemToUnit(board, 99, item).reason).toBe('invalid_cell');
  });

  it('removeItemFromUnit: 按槽位移除', () => {
    const board = createEmptyBoard();
    const a = {
      uid: 'a',
      key: 'A',
      name: 'A',
      imageUrl: '',
      cost: 1,
      star: 1,
      items: [
        { key: 'i1', name: '1', imageUrl: '' },
        { key: 'i2', name: '2', imageUrl: '' },
      ],
    };
    const b1 = placeUnit(board, 0, a);
    const b2 = removeItemFromUnit(b1, 0, 0);
    expect(b2.cells[0]?.items.map((it) => it.key)).toEqual(['i2']);
  });

  it('importFromComp: 导入站位与推荐装备（best-effort）', () => {
    const comp = {
      id: 'c1',
      name: '测试阵容',
      units: [
        { key: 'A', name: '英雄A', imageUrl: 'a.png', cost: 1, star: 2, items: [{ key: 'i1', name: '装备1', imageUrl: 'i1.png' }] },
        { key: 'B', name: '英雄B', imageUrl: 'b.png', cost: 3, star: 1, items: [] },
      ],
      flexUnits: [],
    };
    const positioning = {
      available: true,
      columns: 7,
      rows: 4,
      units: [
        { championKey: 'A', name: '英雄A', cell: 0, concentration: 0.8, sampleN: 10, cost: 1, unlock: [] },
        { championKey: 'B', name: '英雄B', cell: 8, concentration: 0.5, sampleN: 5, cost: 3, unlock: [] },
        { championKey: 'X', name: '未知英雄', cell: 99, concentration: 0.1, sampleN: 1, cost: 5, unlock: [] }, // 越界忽略
        { championKey: 'A', name: '重复', cell: 0, concentration: 0.1, sampleN: 1, cost: 1, unlock: [] }, // 重复忽略
      ],
    };
    const board = importFromComp(comp, positioning);
    expect(board.cols).toBe(7);
    expect(board.rows).toBe(4);
    expect(boardUnitCount(board)).toBe(2);
    expect(board.cells[0]?.key).toBe('A');
    expect(board.cells[0]?.star).toBe(2);
    expect(board.cells[0]?.items[0]?.key).toBe('i1');
    expect(board.cells[8]?.key).toBe('B');
    expect(board.cells[8]?.name).toBe('英雄B');
  });

  it('importFromComp: 缺失 positioning 时按阵容顺序一字排开并保留 star/items', () => {
    const comp = {
      units: [
        { key: 'A', name: '英雄A', imageUrl: 'a.png', cost: 1, star: 2, items: [{ key: 'i1', name: '装备1', imageUrl: 'i1.png' }] },
        { key: 'B', name: '英雄B', imageUrl: 'b.png', cost: 3, star: 3, items: [] },
      ],
      flexUnits: [
        { key: 'C', name: '英雄C', imageUrl: 'c.png', cost: 5, star: 1, items: [{ key: 'i2', name: '装备2', imageUrl: '' }] },
      ],
    };
    const board = importFromComp(comp, null);
    expect(board.cols).toBe(7);
    expect(board.rows).toBe(4);
    expect(boardUnitCount(board)).toBe(3);
    expect(board.cells[0]?.key).toBe('A');
    expect(board.cells[0]?.star).toBe(2);
    expect(board.cells[0]?.items).toEqual([{ key: 'i1', name: '装备1', imageUrl: 'i1.png' }]);
    expect(board.cells[1]?.key).toBe('B');
    expect(board.cells[1]?.star).toBe(3);
    expect(board.cells[2]?.key).toBe('C');
    expect(board.cells[2]?.name).toBe('英雄C');
    expect(board.cells[2]?.cost).toBe(5);
    expect(board.cells[2]?.items[0]?.key).toBe('i2');
    expect(board.cells[3]).toBeNull();
  });

  it('importFromComp: positioning available=false 时回退一字排开', () => {
    const comp = {
      units: [{ key: 'A', name: '英雄A', imageUrl: 'a.png', cost: 2, star: 1, items: [] }],
      flexUnits: [],
    };
    const positioning = { available: false, columns: 7, rows: 4, units: [] };
    const board = importFromComp(comp, positioning);
    expect(boardUnitCount(board)).toBe(1);
    expect(board.cells[0]?.key).toBe('A');
    expect(board.cells[0]?.cost).toBe(2);
  });

  it('importFromComp: positioning 有效但落子结果为空时回退一字排开', () => {
    const comp = {
      units: [{ key: 'A', name: '英雄A', imageUrl: 'a.png', cost: 1, star: 2, items: [{ key: 'i1', name: '装', imageUrl: '' }] }],
      flexUnits: [],
    };
    const positioning = {
      available: true,
      columns: 7,
      rows: 4,
      units: [{ championKey: 'X', name: '越界', cell: 99, concentration: 0.1, sampleN: 1, cost: 1, unlock: [] }],
    };
    const board = importFromComp(comp, positioning);
    expect(boardUnitCount(board)).toBe(1);
    expect(board.cells[0]?.key).toBe('A');
    expect(board.cells[0]?.star).toBe(2);
    expect(board.cells[0]?.items[0]?.key).toBe('i1');
  });

  it('serializeState / parseState: 往返', () => {
    const state = createEmptyState('我的方案');
    const a = { uid: 'a', key: 'A', name: 'A', imageUrl: 'a.png', cost: 2, star: 1, items: [{ key: 'i1', name: '剑', imageUrl: '' }] };
    state.board = placeUnit(state.board, 3, a);
    const payload = serializeState(state);
    expect(payload.version).toBe(1);
    expect(payload.name).toBe('我的方案');
    expect(payload.board.cells[3]?.key).toBe('A');
    const restored = parseState(payload, 'fallback');
    expect(restored.name).toBe('我的方案');
    expect(restored.board.cols).toBe(7);
    expect(restored.board.cells[3]?.key).toBe('A');
    expect(restored.board.cells[3]?.items[0]?.key).toBe('i1');
    // uid should be regenerated
    expect(restored.board.cells[3]?.uid).toBeTruthy();
    expect(restored.board.cells[3]?.uid).not.toBe('a');
  });

  it('parseState: 容错脏数据', () => {
    expect(parseState(null, '空').name).toBe('空');
    expect(parseState({ name: '', board: { cols: 7, rows: 4, cells: [null, 'bad'] } }).board.cells[0]).toBeNull();
    const bad = parseState({ name: 'x', board: { cols: 7, rows: 4, cells: [{ key: 'K', name: '', cost: 'x', star: 9, items: 'no' }] } });
    expect(bad.board.cells[0]?.name).toBe('K');
    expect(bad.board.cells[0]?.star).toBe(3);
    expect(bad.board.cells[0]?.items).toEqual([]);
  });
});

describe('simulator cost filter', () => {
  it('normalizeCostFilter: 保留 1-5 与 5费+ 哨兵，去重/排序/容错非法值', () => {
    expect(COST_FILTER_OPTIONS).toEqual([1, 2, 3, 4, 5]);
    expect(COST_FILTER_MAX).toBe(5);
    expect(COST_FILTER_PLUS).toBe(6);
    expect(normalizeCostFilter([1, 3, 2, 3, 5, 4])).toEqual([1, 2, 3, 4, 5]);
    expect(normalizeCostFilter([0, 7, '2', 2.8, null, undefined, 'x'])).toEqual([2]);
    expect(normalizeCostFilter('bad')).toEqual([]);
    expect(normalizeCostFilter(['5+'])).toEqual([COST_FILTER_PLUS]);
    expect(normalizeCostFilter(['5PLUS', '5p', COST_FILTER_PLUS])).toEqual([COST_FILTER_PLUS]);
    expect(normalizeCostFilter([5, '5+', 1])).toEqual([1, 5, COST_FILTER_PLUS]);
  });

  it('toggleCostFilter: all 清空、单选切换、5费+ 可切换且不收非法值', () => {
    expect(toggleCostFilter([], 1)).toEqual([1]);
    expect(toggleCostFilter([1], 1)).toEqual([]);
    expect(toggleCostFilter([1], 3)).toEqual([1, 3]);
    expect(toggleCostFilter([1, 3], 'all')).toEqual([]);
    expect(toggleCostFilter([2], 'bad')).toEqual([2]);
    expect(toggleCostFilter([], '5+')).toEqual([COST_FILTER_PLUS]);
    expect(toggleCostFilter([COST_FILTER_PLUS], '5+')).toEqual([]);
    expect(toggleCostFilter([5], '5+')).toEqual([5, COST_FILTER_PLUS]);
    expect(toggleCostFilter([1, 5, COST_FILTER_PLUS], '5+')).toEqual([1, 5]);
    expect(toggleCostFilter([1, COST_FILTER_PLUS], '5')).toEqual([1, 5, COST_FILTER_PLUS]);
  });

  it('filterChampionsByCost: 空选=全部、1-5 精确匹配、容错缺字段', () => {
    const champs = [
      { key: 'a', cost: 1 },
      { key: 'b', cost: 2 },
      { key: 'c', cost: 5 },
      { key: 'd', cost: 0 },
      { key: 'e' },
    ];
    expect(filterChampionsByCost(champs, []).map((c) => c.key)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(filterChampionsByCost(champs, [1, 5]).map((c) => c.key)).toEqual(['a', 'c']);
    expect(filterChampionsByCost(champs, [3]).map((c) => c.key)).toEqual([]);
    expect(filterChampionsByCost([null, { key: 'x', cost: 2 }] as Array<{ key: string; cost: number } | null>, [2]).map((c) => (c as { key: string }).key)).toEqual(['x']);
  });

  it('filterChampionsByCost: “5费+”只匹配 cost>5（不含 5 费），可与 1-5 叠加', () => {
    const champs = [
      { key: 'c1', cost: 1 },
      { key: 'c5', cost: 5 },
      { key: 'c6', cost: 6 },
      { key: 'c7', cost: 7 },
      { key: 'c0', cost: 0 },
    ];
    expect(filterChampionsByCost(champs, [COST_FILTER_PLUS]).map((c) => c.key)).toEqual(['c6', 'c7']);
    expect(filterChampionsByCost(champs, ['5+']).map((c) => c.key)).toEqual(['c6', 'c7']);
    expect(filterChampionsByCost(champs, [5]).map((c) => c.key)).toEqual(['c5']);
    expect(filterChampionsByCost(champs, [1, '5+']).map((c) => c.key)).toEqual(['c1', 'c6', 'c7']);
    expect(filterChampionsByCost(champs, [5, COST_FILTER_PLUS]).map((c) => c.key)).toEqual(['c5', 'c6', 'c7']);
  });
});

describe('simulator item category filter', () => {
  it('normalizeItemCategory: 映射已知分类并容错大小写/别名', () => {
    expect(normalizeItemCategory('core')).toBe('core');
    expect(normalizeItemCategory('CORE')).toBe('core');
    expect(normalizeItemCategory('artifact')).toBe('artifact');
    expect(normalizeItemCategory('ornaments')).toBe('artifact');
    expect(normalizeItemCategory('radiant')).toBe('radiant');
    expect(normalizeItemCategory('light')).toBe('radiant');
    expect(normalizeItemCategory('emblem')).toBe('emblem');
    expect(normalizeItemCategory('trait')).toBe('emblem');
    expect(normalizeItemCategory('support')).toBe('support');
    expect(normalizeItemCategory('consumable')).toBe('support');
    expect(normalizeItemCategory('component')).toBe('other');
    expect(normalizeItemCategory('unknown')).toBe('other');
    expect(normalizeItemCategory('')).toBe('other');
    expect(normalizeItemCategory(null)).toBe('other');
  });

  it('normalizeItemFilter/toggleItemFilter: 去重、保持选项顺序、all 清空', () => {
    expect(ITEM_FILTER_OPTIONS.map((o) => o.label)).toEqual(['成装', '神器', '光装', '纹章', '辅助装']);
    expect(normalizeItemFilter(['support', 'core', 'support', 'bad'])).toEqual(['core', 'support']);
    expect(toggleItemFilter([], 'core')).toEqual(['core']);
    expect(toggleItemFilter(['core'], 'core')).toEqual([]);
    expect(toggleItemFilter(['core'], 'emblem')).toEqual(['core', 'emblem']);
    expect(toggleItemFilter(['emblem', 'core'], 'radiant')).toEqual(['core', 'radiant', 'emblem']);
    expect(toggleItemFilter(['core'], 'all')).toEqual([]);
    expect(toggleItemFilter(['core'], 'unknown')).toEqual(['core']);
  });

  it('filterItemsByCategory: 空选=全部（含未知/散件）；选中具体类时只显示匹配类', () => {
    const items = [
      { key: 'i1', category: 'core' },
      { key: 'i2', category: 'artifact' },
      { key: 'i3', category: 'radiant' },
      { key: 'i4', category: 'emblem' },
      { key: 'i5', category: 'support' },
      { key: 'i6', category: 'component' },
      { key: 'i7', category: 'weird' },
      { key: 'i8' },
    ];
    expect(filterItemsByCategory(items, []).map((i) => i.key)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8']);
    expect(filterItemsByCategory(items, ['core']).map((i) => i.key)).toEqual(['i1']);
    expect(filterItemsByCategory(items, ['core', 'radiant', 'emblem']).map((i) => i.key)).toEqual(['i1', 'i3', 'i4']);
    expect(filterItemsByCategory(items, ['support']).map((i) => i.key)).toEqual(['i5']);
    expect(filterItemsByCategory([null, { key: 'x', category: 'CORE' }] as Array<{ key: string; category: string } | null>, ['core']).map((i) => (i as { key: string }).key)).toEqual(['x']);
  });
});

describe('resolvePlanById', () => {
  it('按 id 命中方案', () => {
    const plans = [
      { id: 'p1', name: 'A' },
      { id: 'p2', name: 'B' },
    ];
    expect(resolvePlanById(plans, 'p2')?.name).toBe('B');
  });

  it('找不到或 id 为空返回 null', () => {
    const plans = [{ id: 'p1', name: 'A' }];
    expect(resolvePlanById(plans, 'missing')).toBeNull();
    expect(resolvePlanById(plans, '')).toBeNull();
    expect(resolvePlanById(plans, '   ')).toBeNull();
    expect(resolvePlanById(plans, null)).toBeNull();
    expect(resolvePlanById(plans, undefined)).toBeNull();
  });

  it('容错非数组输入', () => {
    expect(resolvePlanById(null as unknown as Array<{ id: string }>, 'p1')).toBeNull();
  });
});

describe('cycleUnitStar', () => {
  it('1->2, 2->3, 3->1 循环', () => {
    const base = { uid: 'a', key: 'A', name: 'A', imageUrl: '', cost: 1, star: 1, items: [] };
    const b1 = placeUnit(createEmptyBoard(), 0, { ...base, star: 1 });
    const b2 = cycleUnitStar(b1, 0);
    expect(b2.cells[0]?.star).toBe(2);
    expect(b1.cells[0]?.star).toBe(1);

    const b3 = cycleUnitStar(b2, 0);
    expect(b3.cells[0]?.star).toBe(3);

    const b4 = cycleUnitStar(b3, 0);
    expect(b4.cells[0]?.star).toBe(1);
  });

  it('空格/无棋子/越界不变', () => {
    const board = createEmptyBoard();
    expect(cycleUnitStar(board, 0)).toBe(board);
    expect(cycleUnitStar(board, -1)).toBe(board);
    expect(cycleUnitStar(board, 99)).toBe(board);
  });
});
