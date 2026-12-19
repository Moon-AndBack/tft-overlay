import { describe, expect, it } from 'vitest';
import type { ItemBuild } from '../../types';
import {
  BUILD_TABS,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  DEFAULT_SORT_DIR,
  DEFAULT_SORT_KEY,
  PAGE_SIZE,
  availableCategories,
  buildRowCategories,
  buildSourceRows,
  buildTabCounts,
  computeBuildView,
  defaultDirForSort,
  filterBuildRows,
  findBuildTab,
  formatAvgPlacement,
  normalizeCategories,
  paginate,
  searchBuildRows,
  singleItemCategoryOf,
  sortBuildRows,
} from './buildListLogic';

function item(name: string, category: string | undefined = 'core') {
  return { key: `K_${name}`, name, imageUrl: `https://img.test/${name}.png`, category };
}

function makeRow(overrides: Partial<ItemBuild> = {}): ItemBuild {
  const itemCount = overrides.itemCount ?? 100;
  return {
    items: [item('A'), item('B'), item('C')] as ItemBuild['items'],
    itemCount,
    totalChampionCount: 400,
    totalCount: itemCount,
    winCount: 10,
    top4Count: 50,
    avgPlacement: 4,
    winRate: 0.1,
    top4Rate: 0.5,
    ...overrides,
  };
}

describe('BUILD_TABS / 类别常量', () => {
  it('两个来源 tab：套装 = builds、单装 = singleItems；类别固定顺序与中文文案', () => {
    expect(BUILD_TABS).toEqual([
      { key: 'builds', label: '套装', source: 'builds' },
      { key: 'items', label: '单装', source: 'singleItems' },
    ]);
    expect(CATEGORY_ORDER).toEqual(['core', 'artifact', 'radiant', 'support', 'emblem']);
    expect(CATEGORY_LABELS).toEqual({
      core: '成装',
      artifact: '神器',
      radiant: '光明装备',
      support: '辅助装备',
      emblem: '纹章',
    });
    expect(PAGE_SIZE).toBe(20);
    expect(DEFAULT_SORT_KEY).toBe('count');
    expect(DEFAULT_SORT_DIR).toBe('desc');
    expect(defaultDirForSort('placement')).toBe('asc');
    expect(defaultDirForSort('count')).toBe('desc');
    expect(defaultDirForSort('top4')).toBe('desc');
    expect(defaultDirForSort('win')).toBe('desc');
  });

  it('findBuildTab：未知/空回退 builds', () => {
    expect(findBuildTab('items').source).toBe('singleItems');
    expect(findBuildTab('builds').source).toBe('builds');
    expect(findBuildTab('triplet').key).toBe('builds');
    expect(findBuildTab(null).key).toBe('builds');
  });

  it('normalizeCategories：去重、固定顺序、丢弃未知/component 等', () => {
    expect(normalizeCategories(['emblem', 'core', 'emblem'])).toEqual(['core', 'emblem']);
    expect(normalizeCategories(['component', 'support', 'artifact', 'misc'])).toEqual(['artifact', 'support']);
    expect(normalizeCategories('radiant')).toEqual(['radiant']);
    expect(normalizeCategories(undefined)).toEqual([]);
    expect(normalizeCategories([' Core ', 'RADIANT'])).toEqual(['core', 'radiant']);
  });
});

describe('源数据、类别识别与可选类别', () => {
  const detail = {
    builds: [
      makeRow({
        itemCount: 120,
        items: [item('核心甲', 'core'), item('纹章甲', 'emblem'), item('基础件', 'component')] as ItemBuild['items'],
      }),
      makeRow({
        itemCount: 200,
        items: [item('神器甲', 'artifact'), item('辅助甲', 'support'), item('协同', 'synergy')] as ItemBuild['items'],
      }),
      makeRow({
        itemCount: 110,
        items: [item('光明甲', 'radiant'), item('未知', 'misc'), item('核心乙', ' Core ')] as ItemBuild['items'],
      }),
      null as unknown as ItemBuild,
      'bad' as unknown as ItemBuild,
    ],
    singleItems: [
      makeRow({ itemCount: 150, items: [item('无尽之刃', 'core')] as ItemBuild['items'] }),
      makeRow({ itemCount: 130, items: [item('法爆', ' Core ')] as ItemBuild['items'] }),
      makeRow({ itemCount: 90, items: [item('收集者', 'artifact')] as ItemBuild['items'] }),
      makeRow({ itemCount: 80, items: [item('黎明核心', 'radiant')] as ItemBuild['items'] }),
      makeRow({ itemCount: 70, items: [item('纹章', 'emblem')] as ItemBuild['items'] }),
      makeRow({ itemCount: 60, items: [item('军团圣盾', 'support')] as ItemBuild['items'] }),
      makeRow({ itemCount: 50, items: [item('暴风大剑', 'component')] as ItemBuild['items'] }),
      makeRow({ itemCount: 40, items: [item('眼泪', 'component')] as ItemBuild['items'] }),
      makeRow({ itemCount: 30, items: [item('杂项', 'misc')] as ItemBuild['items'] }),
    ],
  };

  it('singleItemCategoryOf / buildRowCategories：trim+小写，缺失返回空串，仅保留已知 5 类', () => {
    expect(singleItemCategoryOf({ items: [item('X', ' Core ')] })).toBe('core');
    expect(singleItemCategoryOf({ items: [{ name: '无分类' }] })).toBe('');
    expect(singleItemCategoryOf({ items: [] })).toBe('');
    expect(singleItemCategoryOf(null)).toBe('');
    expect(singleItemCategoryOf({ items: [null] })).toBe('');
    expect(
      buildRowCategories({
        items: [item('a', 'emblem'), item('b', 'core'), item('c', 'component'), item('d', 'emblem')],
      }),
    ).toEqual(['core', 'emblem']);
    expect(buildRowCategories({ items: [item('x', 'component'), item('y', 'misc')] })).toEqual([]);
  });

  it('buildSourceRows / buildTabCounts：按来源取行并保留源顺序，非法行丢弃', () => {
    expect(buildSourceRows(detail, 'builds')).toHaveLength(3);
    expect(buildSourceRows(detail, 'items')).toHaveLength(9);
    expect(buildSourceRows(detail, 'unknown').map((r) => r.itemCount)).toEqual([120, 200, 110]);
    expect(buildSourceRows(null, 'items')).toEqual([]);
    expect(buildSourceRows({ builds: 'bad' }, 'builds')).toEqual([]);
    expect(buildTabCounts(detail)).toEqual({ builds: 3, items: 9 });
  });

  it('availableCategories(套装)：三件套 items category 并集，固定顺序，排除 component/misc/synergy', () => {
    const rows = buildSourceRows(detail, 'builds');
    expect(availableCategories('builds', rows)).toEqual(['core', 'artifact', 'radiant', 'support', 'emblem']);
    // 只出现部分类别时按固定顺序返回
    const partial = [
      makeRow({ items: [item('纹章', 'emblem'), item('辅助', 'support')] as ItemBuild['items'] }),
      makeRow({ items: [item('神器', 'artifact'), item('基础', 'component')] as ItemBuild['items'] }),
    ];
    expect(availableCategories('builds', partial)).toEqual(['artifact', 'support', 'emblem']);
    expect(
      availableCategories('builds', [makeRow({ items: [item('基础', 'component'), item('杂项', 'misc')] as ItemBuild['items'] })]),
    ).toEqual([]);
  });

  it('availableCategories(单装)：按单件 items[0].category，固定顺序，排除 component/misc', () => {
    const rows = buildSourceRows(detail, 'items');
    expect(availableCategories('items', rows)).toEqual(['core', 'artifact', 'radiant', 'support', 'emblem']);
    expect(availableCategories('items', [])).toEqual([]);
    expect(availableCategories('items', [null, { items: [{ category: 'component' }] }])).toEqual([]);
  });
});

describe('filterBuildRows：多选 OR、空选全部、两类 tab 口径', () => {
  const builds = [
    makeRow({ itemCount: 100, items: [item('核心', 'core')] as ItemBuild['items'] }),
    makeRow({ itemCount: 80, items: [item('核心', 'core'), item('纹章', 'emblem')] as ItemBuild['items'] }),
    makeRow({ itemCount: 60, items: [item('神器', 'artifact'), item('核心', 'core')] as ItemBuild['items'] }),
    makeRow({ itemCount: 40, items: [item('基础', 'component'), item('神器', 'artifact')] as ItemBuild['items'] }),
    makeRow({ itemCount: 20, items: [item('辅助', 'support')] as ItemBuild['items'] }),
  ];
  const singles = [
    makeRow({ itemCount: 150, items: [item('无尽', 'core')] as ItemBuild['items'] }),
    makeRow({ itemCount: 130, items: [item('法爆', ' Core ')] as ItemBuild['items'] }),
    makeRow({ itemCount: 90, items: [item('收集者', 'artifact')] as ItemBuild['items'] }),
    makeRow({ itemCount: 80, items: [item('光明', 'radiant')] as ItemBuild['items'] }),
    makeRow({ itemCount: 70, items: [item('纹章', 'emblem')] as ItemBuild['items'] }),
    makeRow({ itemCount: 60, items: [item('圣盾', 'support')] as ItemBuild['items'] }),
    makeRow({ itemCount: 50, items: [item('大剑', 'component')] as ItemBuild['items'] }),
    makeRow({ itemCount: 30, items: [item('杂项', 'misc')] as ItemBuild['items'] }),
  ];

  it('套装：含任一选中类别装备的三件套保留（选纹章/神器可命中）；空选/未传 = 全部', () => {
    const counts = (rows: ItemBuild[]) => rows.map((r) => r.itemCount);
    expect(counts(filterBuildRows(builds, 'builds', []))).toEqual([100, 80, 60, 40, 20]);
    expect(counts(filterBuildRows(builds, 'builds', undefined))).toEqual([100, 80, 60, 40, 20]);
    expect(counts(filterBuildRows(builds, 'builds', ['emblem']))).toEqual([80]);
    expect(counts(filterBuildRows(builds, 'builds', ['artifact']))).toEqual([60, 40]);
    expect(counts(filterBuildRows(builds, 'builds', ['support']))).toEqual([20]);
    // 多选 OR
    expect(counts(filterBuildRows(builds, 'builds', ['artifact', 'emblem']))).toEqual([80, 60, 40]);
    expect(counts(filterBuildRows(builds, 'builds', ['emblem', 'support']))).toEqual([80, 20]);
    // component 不是筛选项（归一化为空 = 全部）
    expect(counts(filterBuildRows(builds, 'builds', ['component']))).toEqual([100, 80, 60, 40, 20]);
    // 不修改入参
    expect(builds).toHaveLength(5);
  });

  it('单装：单件 items[0].category ∈ 所选集合；空选 = 全部（含 component/misc）', () => {
    const counts = (rows: ItemBuild[]) => rows.map((r) => r.itemCount);
    expect(counts(filterBuildRows(singles, 'items', []))).toEqual([150, 130, 90, 80, 70, 60, 50, 30]);
    expect(counts(filterBuildRows(singles, 'items', ['core']))).toEqual([150, 130]);
    expect(counts(filterBuildRows(singles, 'items', ['support']))).toEqual([60]);
    expect(counts(filterBuildRows(singles, 'items', ['artifact', 'radiant']))).toEqual([90, 80]);
    expect(counts(filterBuildRows(singles, 'items', ['emblem', 'core']))).toEqual([150, 130, 70]);
  });
});

describe('searchBuildRows：装备名包含关键词（大小写不敏感、trim；空 = 全部）', () => {
  const rows = [
    makeRow({ itemCount: 100, items: [item('Infinity Edge', 'core'), item('无尽之刃', 'core')] as ItemBuild['items'] }),
    makeRow({ itemCount: 80, items: [item('Rabadon', 'core'), item('灭世者的死亡之帽', 'core')] as ItemBuild['items'] }),
    makeRow({ itemCount: 60, items: [item('收集者', 'artifact'), item('Infinity Edge', 'core')] as ItemBuild['items'] }),
  ];

  it('任一装备名命中；大小写不敏感；trim；空关键词返回全部；无结果为空数组', () => {
    const counts = (list: ItemBuild[]) => list.map((r) => r.itemCount);
    expect(counts(searchBuildRows(rows, 'infinity'))).toEqual([100, 60]);
    expect(counts(searchBuildRows(rows, '  EDGE '))).toEqual([100, 60]);
    expect(counts(searchBuildRows(rows, '无尽'))).toEqual([100]);
    expect(counts(searchBuildRows(rows, 'RABADON'))).toEqual([80]);
    expect(counts(searchBuildRows(rows, ''))).toEqual([100, 80, 60]);
    expect(counts(searchBuildRows(rows, '   '))).toEqual([100, 80, 60]);
    expect(counts(searchBuildRows(rows, null))).toEqual([100, 80, 60]);
    expect(searchBuildRows(rows, '不存在的装备')).toEqual([]);
  });
});

describe('sortBuildRows：4 键 × 升降、无效排后、并列按 itemCount 降序', () => {
  // 源顺序：A(100,4.5)、B(200,3.9)、C(100,3.0)、D(50,undefined)、E(30,0)、F(80,-1)、G(70,NaN)、H(60,4.5)
  const rows = [
    makeRow({ itemCount: 100, avgPlacement: 4.5, top4Rate: 0.5, winRate: 0.1, items: [item('A')] as ItemBuild['items'] }),
    makeRow({ itemCount: 200, avgPlacement: 3.9, top4Rate: 0.6, winRate: 0.2, items: [item('B')] as ItemBuild['items'] }),
    makeRow({ itemCount: 100, avgPlacement: 3.0, top4Rate: 0.4, winRate: 0.3, items: [item('C')] as ItemBuild['items'] }),
    makeRow({ itemCount: 50, avgPlacement: undefined, top4Rate: undefined, winRate: undefined, items: [item('D')] as ItemBuild['items'] }),
    makeRow({ itemCount: 30, avgPlacement: 0, top4Rate: 0.5, winRate: 0.2, items: [item('E')] as ItemBuild['items'] }),
    makeRow({ itemCount: 80, avgPlacement: -1, top4Rate: 0.1, winRate: 0.1, items: [item('F')] as ItemBuild['items'] }),
    makeRow({ itemCount: 70, avgPlacement: Number.NaN, top4Rate: Number.NaN, winRate: Number.NaN, items: [item('G')] as ItemBuild['items'] }),
    makeRow({ itemCount: 60, avgPlacement: 4.5, top4Rate: 0.5, winRate: 0.05, items: [item('H')] as ItemBuild['items'] }),
  ];
  const names = (list: ItemBuild[]) => list.map((r) => r.items[0].name);

  it('场次（count）：默认降序；asc 升序；并列保持源顺序；不修改入参', () => {
    expect(names(sortBuildRows(rows))).toEqual(['B', 'A', 'C', 'F', 'G', 'H', 'D', 'E']);
    expect(names(sortBuildRows(rows, 'count', 'desc'))).toEqual(['B', 'A', 'C', 'F', 'G', 'H', 'D', 'E']);
    expect(names(sortBuildRows(rows, 'count', 'asc'))).toEqual(['E', 'D', 'H', 'G', 'F', 'A', 'C', 'B']);
    expect(names(rows)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  });

  it('平均名次（placement）：asc 最优在前、无效（undefined/<=0/NaN）排后；desc 反向但无效仍排后；并列 itemCount 降序', () => {
    // 有效升序：C(3.0) → B(3.9) → A(4.5,100场) → H(4.5,60场)；无效排后且并列按 itemCount 降序：F(80),G(70),D(50),E(30)
    expect(names(sortBuildRows(rows, 'placement', 'asc'))).toEqual(['C', 'B', 'A', 'H', 'F', 'G', 'D', 'E']);
    expect(names(sortBuildRows(rows, 'placement', 'desc'))).toEqual(['A', 'H', 'B', 'C', 'F', 'G', 'D', 'E']);
  });

  it('前四率（top4）：desc 降序、asc 升序，无效排后，并列按 itemCount 降序', () => {
    // 有效：B 0.6 → A(0.5,100) → H(0.5,60) → E(0.5,30) → C 0.4 → F 0.1；无效排后按 itemCount 降序 G(70),D(50)
    expect(names(sortBuildRows(rows, 'top4', 'desc'))).toEqual(['B', 'A', 'H', 'E', 'C', 'F', 'G', 'D']);
    expect(names(sortBuildRows(rows, 'top4', 'asc'))).toEqual(['F', 'C', 'A', 'H', 'E', 'B', 'G', 'D']);
  });

  it('胜率（win）：desc 降序、asc 升序，无效排后，并列按 itemCount 降序', () => {
    // 有效：C 0.3 → B 0.2(200) → E 0.2(30) → A 0.1(100) → F 0.1(80) → H 0.05；无效排后 G(70),D(50)
    expect(names(sortBuildRows(rows, 'win', 'desc'))).toEqual(['C', 'B', 'E', 'A', 'F', 'H', 'G', 'D']);
    expect(names(sortBuildRows(rows, 'win', 'asc'))).toEqual(['H', 'A', 'F', 'B', 'E', 'C', 'G', 'D']);
  });

  it('完全并列（主指标与 itemCount 均相同）保持源顺序', () => {
    const ties = [
      makeRow({ itemCount: 50, top4Rate: 0.5, items: [item('T1')] as ItemBuild['items'] }),
      makeRow({ itemCount: 50, top4Rate: 0.5, items: [item('T2')] as ItemBuild['items'] }),
      makeRow({ itemCount: 50, top4Rate: 0.5, items: [item('T3')] as ItemBuild['items'] }),
    ];
    expect(names(sortBuildRows(ties, 'top4', 'desc'))).toEqual(['T1', 'T2', 'T3']);
    expect(names(sortBuildRows(ties, 'top4', 'asc'))).toEqual(['T1', 'T2', 'T3']);
  });
});

describe('paginate：每页 20 条与页码 clamp', () => {
  const rows = Array.from({ length: 21 }, (_, index) => makeRow({ itemCount: 21 - index }));

  it('21 条分 2 页；首页 20 条、次页 1 条；边界 clamp', () => {
    const first = paginate(rows, 1);
    expect(first.page).toBe(1);
    expect(first.totalPages).toBe(2);
    expect(first.start).toBe(0);
    expect(first.end).toBe(20);
    expect(first.rows).toHaveLength(20);
    expect(first.rows[0].itemCount).toBe(21);

    const second = paginate(rows, 2);
    expect(second).toMatchObject({ page: 2, totalPages: 2, start: 20, end: 21 });
    expect(second.rows.map((r) => r.itemCount)).toEqual([1]);

    expect(paginate(rows, 0)).toMatchObject({ page: 1, start: 0, end: 20 });
    expect(paginate(rows, -3)).toMatchObject({ page: 1, start: 0, end: 20 });
    expect(paginate(rows, 99)).toMatchObject({ page: 2, start: 20, end: 21 });
    expect(paginate(rows, 1.9)).toMatchObject({ page: 1 });
    expect(paginate(rows, Number.NaN)).toMatchObject({ page: 1 });
    expect(paginate(rows)).toMatchObject({ page: 1 });
  });

  it('20 条整 1 页；0 条 totalPages=1 空页；40/41 条边界', () => {
    expect(paginate(rows.slice(0, 20), 2)).toMatchObject({ page: 1, totalPages: 1, start: 0, end: 20 });
    expect(paginate(rows.slice(0, 20), 2).rows).toHaveLength(20);
    expect(paginate([], 5)).toEqual({ page: 1, totalPages: 1, start: 0, end: 0, rows: [] });
    expect(paginate(rows.slice(0, 20).concat(rows.slice(0, 20)), 2)).toMatchObject({
      page: 2,
      totalPages: 2,
      start: 20,
      end: 40,
    });
    expect(paginate(rows.concat(rows), 3)).toMatchObject({ page: 3, totalPages: 3, start: 40, end: 42 });
  });
});

describe('computeBuildView：组合过滤/搜索/排序/分页', () => {
  function makeDetail(total = 25) {
    const builds = Array.from({ length: total }, (_, index) => {
      const n = index + 1;
      return makeRow({
        itemCount: n * 10,
        avgPlacement: 3 + (n % 5) * 0.3,
        top4Rate: 0.4 + (n % 3) * 0.05,
        winRate: 0.05 + (n % 4) * 0.03,
        items: [
          item(`Sword-${n}`, n % 4 === 0 ? 'emblem' : 'core'),
          item(`Extra-${n}`, n % 5 === 0 ? 'artifact' : 'core'),
          item('Base', 'component'),
        ] as ItemBuild['items'],
      });
    });
    return {
      builds,
      singleItems: [
        makeRow({ itemCount: 300, items: [item('Infinity Sword', 'core')] as ItemBuild['items'] }),
        makeRow({ itemCount: 200, items: [item('Emblem X', 'emblem')] as ItemBuild['items'] }),
        makeRow({ itemCount: 100, items: [item('Component Y', 'component')] as ItemBuild['items'] }),
      ],
    };
  }

  it('默认：套装 tab、count 降序、第 1 页 20 条；可用类别固定顺序且不含 component', () => {
    const detail = makeDetail(25);
    const view = computeBuildView({ detail });
    expect(view.tab.key).toBe('builds');
    expect(view.sourceRows).toHaveLength(25);
    expect(view.available).toEqual(['core', 'artifact', 'emblem']);
    expect(view.selected).toEqual([]);
    expect(view.matched).toHaveLength(25);
    expect(view.total).toBe(25);
    expect(view.page).toBe(1);
    expect(view.totalPages).toBe(2);
    expect(view.start).toBe(0);
    expect(view.end).toBe(20);
    expect(view.rows).toHaveLength(20);
    expect(view.rows[0].itemCount).toBe(250);
    expect(view.rows[19].itemCount).toBe(60);
    expect(view.counts).toEqual({ builds: 25, items: 3 });
    expect(view.isEmptySource).toBe(false);
    expect(view.isEmptyResult).toBe(false);

    const second = computeBuildView({ detail, page: 2 });
    expect(second.rows.map((r) => r.itemCount)).toEqual([50, 40, 30, 20, 10]);
    expect(computeBuildView({ detail, page: 99 }).page).toBe(2);
  });

  it('类别 OR + 搜索 + 排序 + 越界页码 clamp；非当前 tab 类别被忽略', () => {
    const detail = makeDetail(25);
    // 套装选 emblem + artifact：任一装备命中；搜索 sword-2 命中 Sword-2 与 Sword-20..25 中命中项
    const view = computeBuildView({
      detail,
      tab: 'builds',
      categories: ['emblem', 'artifact'],
      query: 'SWORD-2',
      sortKey: 'count',
      sortDir: 'asc',
      page: 99,
    });
    expect(view.available).toEqual(['core', 'artifact', 'emblem']);
    expect(view.selected).toEqual(['artifact', 'emblem']);
    // Sword-2(core) + Extra-2(core) 不命中；Sword-20(emblem) 命中，Sword-24(emblem) 命中，Sword-25+Extra-25(artifact) 命中...
    expect(view.matched.length).toBeGreaterThan(0);
    expect(view.matched.every((r) => r.items.some((it) => it.name.toLowerCase().includes('sword-2')))).toBe(true);
    expect(view.matched.every((r) => r.items.some((it) => it.category === 'emblem' || it.category === 'artifact'))).toBe(true);
    const counts = view.matched.map((r) => r.itemCount);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(view.page).toBe(view.totalPages);

    // 单装 tab：component 不可选（传入被忽略），但「全部」中可见 component 单件
    const allItems = computeBuildView({ detail, tab: 'items' });
    expect(allItems.available).toEqual(['core', 'emblem']);
    expect(allItems.total).toBe(3);
    const onlyComponent = computeBuildView({ detail, tab: 'items', categories: ['component'] });
    expect(onlyComponent.selected).toEqual([]);
    expect(onlyComponent.total).toBe(3);
    const emblemOnly = computeBuildView({ detail, tab: 'items', categories: ['emblem'] });
    expect(emblemOnly.rows.map((r) => r.items[0].name)).toEqual(['Emblem X']);
  });

  it('空源数据 / 筛选无结果标记与空态；非法入参容错', () => {
    expect(computeBuildView({ detail: null })).toMatchObject({
      isEmptySource: true,
      isEmptyResult: false,
      total: 0,
      page: 1,
      totalPages: 1,
      rows: [],
    });
    const view = computeBuildView({
      detail: makeDetail(3),
      query: '不存在',
      sortKey: 'bad',
      sortDir: 'bad',
      page: 5,
    });
    expect(view.isEmptySource).toBe(false);
    expect(view.isEmptyResult).toBe(true);
    expect(view.total).toBe(0);
    expect(view.rows).toEqual([]);
    expect(view.page).toBe(1);
    expect(view.totalPages).toBe(1);
  });
});

describe('formatAvgPlacement', () => {
  it('有效正数固定 2 位；0/负数/NaN/缺失显示 —', () => {
    expect(formatAvgPlacement(4.123)).toBe('4.12');
    expect(formatAvgPlacement('3.5')).toBe('3.50');
    expect(formatAvgPlacement(0)).toBe('—');
    expect(formatAvgPlacement(-1)).toBe('—');
    expect(formatAvgPlacement(Number.NaN)).toBe('—');
    expect(formatAvgPlacement(undefined)).toBe('—');
    expect(formatAvgPlacement(null)).toBe('—');
  });
});
