import { describe, expect, it } from 'vitest';
import type { CacheInfo, Comp, CompsMeta, Trait, Unit } from '../../types';
import {
  COMPARE_FULL_MESSAGE,
  COMPARE_INVALID_MESSAGE,
  buildDetailStatus,
  buildListStatus,
  compHasEmblem,
  compareRejectMessage,
  filterComps,
  filterCompsByEmblem,
  findComp,
  groupComps,
  nextFilters,
  normalizeComps,
  normalizeSearch,
  overviewInfo,
  overviewIsEmpty,
  tierGroupBadgeText,
  tierGroupTitle,
} from './logic';

function unit(name: string, key = `U_${name}`): Unit {
  return {
    key,
    name,
    imageUrl: '',
    cost: 3,
    items: [],
    star: 2,
    role: 'carry',
    isCore: false,
    priority: null,
    unlock: [],
  };
}

function trait(name: string): Trait {
  return { key: `T_${name}`, name, imageUrl: '', count: 2, style: 'bronze', description: '', levels: [] };
}

function comp(id: string, name: string, extra: Partial<Comp> = {}): Comp {
  return {
    id,
    name,
    tier: 'S',
    rank: 1,
    stats: { avgPlacement: 4, winRate: 0.1, top2Rate: 0.2, top4Rate: 0.5, pickRate: 0.1, count: 10, score: 9 },
    cost: 20,
    level: 9,
    isReroll: false,
    difficulty: 2,
    teamCode: '',
    units: [unit('阿狸')],
    flexUnits: [],
    traits: [trait('法师')],
    requirementBadges: [],
    ...extra,
  };
}

const META: CompsMeta = {
  patch: '19.2',
  artifactVersion: 'set19-v48',
  runId: 'run-1',
  updatedAt: '2026-12-17T00:00:00.000Z',
  region: 'global',
  tier: 'PLATINUM+',
  window: '72',
  gameCount: 12345,
  newPatchAnalyzing: false,
};

const CACHE: CacheInfo = { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' };

describe('filterComps / normalizeComps', () => {
  const list = [
    comp('a', '法师阿狸阵', { units: [unit('阿狸')], flexUnits: [unit('璐璐')], traits: [trait('法师')] }),
    comp('b', '战士盖伦阵', { units: [unit('盖伦')], flexUnits: [], traits: [trait('战士')] }),
  ];

  it('空/空白关键词返回全部合法条目；非数组输入返回 []', () => {
    expect(filterComps(list, '')).toEqual(list);
    expect(filterComps(list, '   ')).toEqual(list);
    expect(filterComps(list, null)).toEqual(list);
    expect(filterComps(null, '阿狸')).toEqual([]);
    expect(filterComps('bad', '阿狸')).toEqual([]);
  });

  it('按名称 / 主力英雄 / 灵活位英雄 / 羁绊 / 需求徽章名匹配，大小写不敏感，忽略首尾空白', () => {
    expect(filterComps(list, '阿狸').map((c) => c.id)).toEqual(['a']);
    expect(filterComps(list, '盖伦').map((c) => c.id)).toEqual(['b']);
    expect(filterComps(list, '法师').map((c) => c.id)).toEqual(['a']);
    expect(filterComps(list, '璐璐').map((c) => c.id)).toEqual(['a']);
    expect(filterComps(list, '不存在')).toEqual([]);
    const en = [comp('c', 'Aphelios Carry', { traits: [trait('Mage')] })];
    expect(filterComps(en, 'aphelios').map((c) => c.id)).toEqual(['c']);
    expect(filterComps(en, '  MAGE  ').map((c) => c.id)).toEqual(['c']);
    const badges = [
      comp('aug', '瑟提阵', {
        requirementBadges: [
          { type: 'augment', key: 'DA_Sett19_HeroAugment', name: '爆梗重拳', imageUrl: '', description: '' },
        ],
      }),
      comp('emblem', '纹章阵', {
        requirementBadges: [
          { type: 'emblem', key: 'DA_Oceansong19_Emblem', name: '海之歌纹章', imageUrl: '', description: '' },
        ],
      }),
    ];
    expect(filterComps(badges, '爆梗').map((c) => c.id)).toEqual(['aug']);
    expect(filterComps(badges, '海之歌').map((c) => c.id)).toEqual(['emblem']);
    expect(filterComps(badges, '重拳').map((c) => c.id)).toEqual(['aug']);
  });

  it('容错：非对象条目被跳过，不影响命中', () => {
    const dirty: unknown[] = [null, undefined, 'x', list[0], 123];
    expect(normalizeComps(dirty).map((c) => c.id)).toEqual(['a']);
    expect(filterComps(dirty, '阿狸').map((c) => c.id)).toEqual(['a']);
  });
});

describe('normalizeSearch', () => {
  it('trim 后原文与小写关键词', () => {
    expect(normalizeSearch('  Aphelios  ')).toEqual({ rawQuery: 'Aphelios', q: 'aphelios' });
    expect(normalizeSearch('   ')).toEqual({ rawQuery: '', q: '' });
    expect(normalizeSearch(undefined)).toEqual({ rawQuery: '', q: '' });
  });
});

describe('groupComps', () => {
  it('按 S → A → B → C → D → 未分级 排序，空组省略；同 rank 时保持源顺序', () => {
    const items = [
      comp('none1', '未分级1', { tier: '未知' }),
      comp('c1', 'C1', { tier: 'C' }),
      comp('s1', 'S1', { tier: 'S' }),
      comp('a1', 'A1', { tier: 'a' }),
      comp('s2', 'S2', { tier: 's' }),
      comp('d1', 'D1', { tier: 'D' }),
      comp('b1', 'B1', { tier: 'B' }),
    ];
    const groups = groupComps(items);
    expect(groups.map((g) => g.key)).toEqual(['S', 'A', 'B', 'C', 'D', 'none']);
    expect(groups.map((g) => g.cls)).toEqual([
      'tier-s',
      'tier-a',
      'tier-b',
      'tier-c',
      'tier-d',
      'tier-none',
    ]);
    expect(groups.map((g) => g.label)).toEqual(['S 级', 'A 级', 'B 级', 'C 级', 'D 级', '未分级']);
    expect(groups[0].comps.map((c) => c.id)).toEqual(['s1', 's2']);
    expect(groups[1].comps.map((c) => c.id)).toEqual(['a1']);
    expect(groups[5].comps.map((c) => c.id)).toEqual(['none1']);
    // 未传 tier 归入未分级
    expect(groupComps([comp('x', 'X', { tier: '' })]).map((g) => g.key)).toEqual(['none']);
    expect(groupComps(null)).toEqual([]);
  });

  it('组内按 rank 升序；rank<=0 排最后并保持源顺序', () => {
    const items = [
      comp('s4', 'S4', { tier: 'S', rank: 4 }),
      comp('s0a', 'S0A', { tier: 'S', rank: 0 }),
      comp('s2', 'S2', { tier: 'S', rank: 2 }),
      comp('s-neg', 'S负', { tier: 'S', rank: -1 }),
      comp('s1', 'S1', { tier: 'S', rank: 1 }),
      comp('s0b', 'S0B', { tier: 'S', rank: 0 }),
      comp('s3', 'S3', { tier: 'S', rank: 3 }),
    ];
    const groups = groupComps(items);
    expect(groups.map((g) => g.key)).toEqual(['S']);
    expect(groups[0].comps.map((c) => c.id)).toEqual(['s1', 's2', 's3', 's4', 's0a', 's-neg', 's0b']);
    expect(groups[0].comps.map((c) => c.rank)).toEqual([1, 2, 3, 4, 0, -1, 0]);
  });

  it('Tier 分组徽章文字与标题', () => {
    expect(tierGroupBadgeText('S')).toBe('S');
    expect(tierGroupBadgeText('none')).toBe('–');
    expect(tierGroupTitle('S 级')).toBe('S 级阵容');
    expect(tierGroupTitle('未分级')).toBe('未分级阵容');
  });
});

describe('findComp', () => {
  const fromList = comp('same', '列表版');
  const detailSnap = comp('same', '快照版');
  const detailResp = comp('same', '详情版');
  const onlySnap = comp('snap', '仅快照');
  const onlyResp = comp('resp', '仅详情响应');

  it('优先级：列表 → 详情快照 → 详情响应 comp', () => {
    expect(findComp([fromList], 'same', detailSnap, detailResp)).toBe(fromList);
    expect(findComp([], 'same', detailSnap, detailResp)).toBe(detailSnap);
    expect(findComp([], 'same', null, detailResp)).toBe(detailResp);
    expect(findComp([fromList], 'snap', onlySnap)).toBe(onlySnap);
    expect(findComp([fromList], 'resp', null, onlyResp)).toBe(onlyResp);
  });

  it('空 id / 未找到返回 null', () => {
    expect(findComp([fromList], '')).toBeNull();
    expect(findComp([fromList], null)).toBeNull();
    expect(findComp([fromList], undefined)).toBeNull();
    expect(findComp([fromList], 'missing')).toBeNull();
    expect(findComp(null, 'same')).toBeNull();
  });
});

describe('overviewInfo / overviewIsEmpty', () => {
  it('完整 meta + 缓存回退', () => {
    const info = overviewInfo(META, { fromCache: true, cachedAt: null });
    expect(info).toEqual({
      gameCount: 12345,
      updatedAt: '2026-12-17T00:00:00.000Z',
      artifactVersion: 'set19-v48',
      newPatchAnalyzing: false,
      fromCache: true,
    });
    expect(overviewIsEmpty(info)).toBe(false);
  });

  it('gameCount=0 属有效样本数；null/非有限数不展示', () => {
    expect(overviewInfo({ ...META, gameCount: 0 }, CACHE).gameCount).toBe(0);
    expect(overviewInfo({ ...META, gameCount: null, updatedAt: null, artifactVersion: null }, null)).toEqual({
      gameCount: null,
      updatedAt: '',
      artifactVersion: '',
      newPatchAnalyzing: false,
      fromCache: false,
    });
    expect(overviewIsEmpty(overviewInfo({ ...META, gameCount: null, updatedAt: null, artifactVersion: null }, null))).toBe(true);
    const nanMeta: CompsMeta = { ...META, gameCount: Number.NaN };
    expect(overviewInfo(nanMeta, null).gameCount).toBeNull();
  });

  it('newPatchAnalyzing 标签与空 meta 容错', () => {
    expect(overviewInfo({ ...META, newPatchAnalyzing: true }, null).newPatchAnalyzing).toBe(true);
    expect(overviewInfo(null, null)).toEqual({
      gameCount: null,
      updatedAt: '',
      artifactVersion: '',
      newPatchAnalyzing: false,
      fromCache: false,
    });
  });
});

describe('compareRejectMessage / nextFilters', () => {
  it('对比篮满 3 与其它原因文案逐字对齐旧 comps.js', () => {
    expect(compareRejectMessage('full')).toBe(COMPARE_FULL_MESSAGE);
    expect(compareRejectMessage('full')).toBe('对比篮最多 3 个阵容，请先移出部分阵容');
    expect(compareRejectMessage('invalid')).toBe(COMPARE_INVALID_MESSAGE);
    expect(compareRejectMessage('invalid')).toBe('无法加入对比篮');
    expect(compareRejectMessage(undefined)).toBe('无法加入对比篮');
  });

  it('nextFilters 合并 patch 并规范化默认值', () => {
    const base = { region: 'global', tier: 'EMERALD+', window: '72' };
    expect(nextFilters(base, 'tier', 'MASTER')).toEqual({ region: 'global', tier: 'MASTER', window: '72' });
    expect(nextFilters(base, 'window', '24')).toEqual({ region: 'global', tier: 'EMERALD+', window: '24' });
    expect(nextFilters(base, 'region', 'kr')).toEqual({ region: 'kr', tier: 'EMERALD+', window: '72' });
    expect(nextFilters(base, 'region', '  ')).toEqual(base);
  });
});

describe('filterCompsByEmblem / compHasEmblem', () => {
  const emblemItem = { key: 'I_EMBLEM', name: '海之歌纹章', imageUrl: '' };
  const normalItem = { key: 'I_SWORD', name: '暴风大剑', imageUrl: '' };
  const list = [
    comp('plain', '普通阵', { units: [unit('阿狸')] }),
    comp('emblem', '纹章阵', {
      units: [{ ...unit('盖伦'), items: [normalItem, emblemItem] }],
    }),
    comp('badge', '需求徽章阵', {
      units: [unit('璐璐')],
      requirementBadges: [
        { type: 'emblem', key: 'E', name: '纹章徽章', imageUrl: '', description: '' },
      ],
    }),
  ];

  it('includeEmblem=true 原样返回（默认不过滤）', () => {
    expect(filterCompsByEmblem(list, true).map((c) => c.id)).toEqual(['plain', 'emblem', 'badge']);
  });

  it('includeEmblem=false 只剔除 units[].items[].name 含「纹章」的阵容（需求徽章不算）', () => {
    expect(filterCompsByEmblem(list, false).map((c) => c.id)).toEqual(['plain', 'badge']);
    expect(compHasEmblem(list[1])).toBe(true);
    expect(compHasEmblem(list[0])).toBe(false);
    expect(compHasEmblem(list[2])).toBe(false);
  });

  it('非数组输入返回 []；脏 units / items 容错按不含纹章处理', () => {
    expect(filterCompsByEmblem(null, false)).toEqual([]);
    const dirty = [
      comp('dirty', '脏数据', {
        units: [{ ...unit('X'), items: [null, 'x', { name: 1 }] } as unknown as Unit],
      }),
      comp('missing', '缺字段', { units: undefined as unknown as Unit[] }),
    ];
    expect(filterCompsByEmblem(dirty, false).map((c) => c.id)).toEqual(['dirty', 'missing']);
  });
});

describe('buildListStatus / buildDetailStatus', () => {
  it('列表：error 优先，其次 loading（cache/meta 置空），成功带 cache/meta', () => {
    expect(buildListStatus({ loading: false, error: '炸了', cache: CACHE, meta: META })).toEqual({
      loading: false,
      error: '炸了',
      cache: null,
      meta: null,
      local: false,
      label: '',
    });
    expect(buildListStatus({ loading: true, error: null, cache: CACHE, meta: META })).toEqual({
      loading: true,
      error: null,
      cache: null,
      meta: null,
      local: false,
      label: '',
    });
    expect(buildListStatus({ loading: false, error: null, cache: CACHE, meta: META })).toEqual({
      loading: false,
      error: null,
      cache: CACHE,
      meta: META,
      local: false,
      label: '',
    });
  });

  it('详情：加载中 loading；失败 error；成功用 detail cache/meta，meta 缺失回退列表 meta', () => {
    const resp = {
      cache: CACHE,
      meta: META,
    };
    expect(buildDetailStatus({ loading: true, error: null, response: null, listMeta: META })).toEqual({
      loading: true,
      error: null,
      cache: null,
      meta: null,
      local: false,
      label: '',
    });
    expect(buildDetailStatus({ loading: false, error: '失败', response: null, listMeta: META })).toEqual({
      loading: false,
      error: '失败',
      cache: null,
      meta: null,
      local: false,
      label: '',
    });
    expect(buildDetailStatus({ loading: false, error: null, response: resp, listMeta: null })).toEqual({
      loading: false,
      error: null,
      cache: CACHE,
      meta: META,
      local: false,
      label: '',
    });
    const noMetaResp = {
      cache: { fromCache: true, cachedAt: null },
      meta: null,
    };
    expect(
      buildDetailStatus({ loading: false, error: null, response: noMetaResp, listMeta: META }),
    ).toEqual({
      loading: false,
      error: null,
      cache: { fromCache: true, cachedAt: null },
      meta: META,
      local: false,
      label: '',
    });
  });
});
