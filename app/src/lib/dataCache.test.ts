import { describe, expect, it } from 'vitest';
import type {
  AugmentsResponse,
  Champion,
  ChampionDetailResponse,
  ChampionsResponse,
  Comp,
  CompDetailResponse,
  CompsResponse,
  Item,
  ItemsGuideResponse,
  ItemStatsResponse,
} from '../types';
import {
  championDetailCacheKey,
  championsCacheKey,
  compDetailCacheKey,
  compsCacheKey,
  createDataCache,
  dataCache,
  itemStatsCacheKey,
} from './dataCache';

const cacheInfo = { fromCache: false, cachedAt: null };
const compsMeta = {
  patch: null,
  artifactVersion: null,
  runId: null,
  updatedAt: null,
  region: 'global',
  tier: 'PLATINUM+',
  window: '72',
  gameCount: null,
  newPatchAnalyzing: false,
};
const championMeta = { patch: null, version: null, region: 'global', updatedAt: null };
const simpleMeta = { patch: null, version: null, updatedAt: null };

function makeChampion(key: string, overrides: Partial<Champion> = {}): Champion {
  return {
    key,
    name: `英雄${key}`,
    cost: 1,
    imageUrl: `https://img/${key}.png`,
    traits: [{ name: '羁绊' }],
    stats: { totalCount: 0, winCount: 0, top4Count: 0, avgPlacement: 0, winRate: 0, top4Rate: 0 },
    ability: { name: '', description: '', imageUrl: '' },
    role: '',
    unlock: [],
    ...overrides,
  };
}

function makeComp(id = 'c1'): Comp {
  return {
    id,
    name: `阵容${id}`,
    tier: 'S',
    rank: 1,
    stats: { avgPlacement: 4.5, winRate: 0.1, top2Rate: 0.2, top4Rate: 0.5, pickRate: 0.05, count: 100, score: 1 },
    cost: 10,
    level: 9,
    isReroll: false,
    difficulty: null,
    teamCode: '',
    units: [],
    flexUnits: [],
    traits: [],
    requirementBadges: [],
  };
}

function compsResponse(): CompsResponse {
  return { comps: [makeComp()], meta: compsMeta, cache: cacheInfo };
}

function compDetailResponse(id = 'c1'): CompDetailResponse {
  return {
    comp: makeComp(id),
    positioning: { available: false, columns: 7, rows: 4, units: [] },
    meta: compsMeta,
    cache: cacheInfo,
  };
}

function championsResponse(champions: Champion[]): ChampionsResponse {
  return { champions, meta: championMeta, cache: cacheInfo };
}

function championDetailResponse(champion: Champion): ChampionDetailResponse {
  return { champion, stats: champion.stats, builds: [], singleItems: [], meta: championMeta, cache: cacheInfo };
}

function augmentsResponse(): AugmentsResponse {
  return { augments: [], meta: simpleMeta, cache: cacheInfo };
}

function makeItem(key: string, overrides: Partial<Item> = {}): Item {
  return {
    key,
    name: key,
    imageUrl: '',
    description: '',
    category: 'component',
    components: [],
    isUncraftable: false,
    ...overrides,
  };
}

function itemsGuideResponse(items: Item[], components: Item[] = []): ItemsGuideResponse {
  return { items, components, meta: simpleMeta, cache: cacheInfo };
}

function itemStatsResponse(): ItemStatsResponse {
  return {
    items: [],
    meta: { version: null, region: 'global', tier: 'PLATINUM+', season: null },
    cache: cacheInfo,
  };
}

describe('dataCache 键格式（与旧 store.js 一致）', () => {
  it('各模块 key 组合', () => {
    expect(compsCacheKey()).toBe('comps:global|EMERALD+|72');
    expect(compsCacheKey({ region: 'kr', tier: 'DIAMOND', window: '24' })).toBe('comps:kr|DIAMOND|24');
    expect(compsCacheKey({ region: ' kr ' })).toBe('comps:kr|EMERALD+|72');
    expect(compsCacheKey({ region: 'kr', version: '19.2', runId: 'run-1' })).toBe(
      'comps:kr|EMERALD+|72|19.2|run-1',
    );

    expect(compDetailCacheKey({ region: 'kr' }, 'deck1')).toBe('comp-detail:kr|EMERALD+|72:deck1');
    expect(compDetailCacheKey(undefined, 'd')).toBe('comp-detail:global|EMERALD+|72:d');
    expect(compDetailCacheKey({ region: 'na', tier: 'MASTER', window: '48' }, '')).toBe('comp-detail:na|MASTER|48:');

    expect(championsCacheKey('KR')).toBe('champions:KR');
    expect(championsCacheKey('  ')).toBe('champions:global');
    expect(championsCacheKey()).toBe('champions:global');

    expect(championDetailCacheKey('kr', '  ', 'DA_Ahri')).toBe('champion-detail:kr|EMERALD+:DA_Ahri');
    expect(championDetailCacheKey(' na ', 'MASTER', 'K')).toBe('champion-detail:na|MASTER:K');

    expect(itemStatsCacheKey()).toBe('item-stats:global|EMERALD+');
    expect(itemStatsCacheKey({ region: 'na', tier: 'MASTER' })).toBe('item-stats:na|MASTER');
    expect(itemStatsCacheKey('bad')).toBe('item-stats:global|EMERALD+');
  });
});

describe('createDataCache 读写', () => {
  it('get 初始为 null，set 返回 { response, fetchedAt }，实例间隔离', () => {
    const a = createDataCache();
    const b = createDataCache();
    expect(a.getComps()).toBeNull();
    const before = Date.now();
    const response = compsResponse();
    const entry = a.setComps(undefined, response);
    expect(entry.response).toBe(response);
    expect(entry.fetchedAt).toBeGreaterThanOrEqual(before);
    expect(entry.fetchedAt).toBeLessThanOrEqual(Date.now());
    expect(a.getComps()).toBe(entry);
    expect(a.getComps({ region: 'global', tier: 'PLATINUM+', window: '72' })).toBe(entry);
    expect(a.getComps({ region: 'kr' })).toBeNull();
    expect(b.getComps()).toBeNull();
    const kr = a.setComps({ region: ' kr ' }, compsResponse());
    expect(a.getComps({ region: 'kr' })).toBe(kr);
    expect(a.getComps()).toBe(entry);
  });

  it('阵容详情按 filters + deckId 隔离', () => {
    const c = createDataCache();
    expect(c.getCompDetail(undefined, 'd1')).toBeNull();
    const detail = compDetailResponse('d1');
    const entry = c.setCompDetail({ region: 'kr' }, 'd1', detail);
    expect(entry.response).toBe(detail);
    expect(c.getCompDetail({ region: ' kr ' }, 'd1')).toBe(entry);
    expect(c.getCompDetail({ region: 'kr' }, 'd2')).toBeNull();
    expect(c.getCompDetail({ region: 'na' }, 'd1')).toBeNull();
    expect(c.getCompDetail(undefined, 'd1')).toBeNull();
  });

  it('英雄列表 / 英雄详情 / 符文 / 图鉴 / 装备统计', () => {
    const c = createDataCache();
    expect(c.getChampions()).toBeNull();
    const champ = makeChampion('A');
    const cr = championsResponse([champ]);
    const ce = c.setChampions(' kr ', cr);
    expect(ce).toEqual({ response: cr, fetchedAt: ce.fetchedAt });
    expect(c.getChampions('kr')).toBe(ce);
    expect(c.getChampions()).toBeNull();

    expect(c.getChampionDetail('kr', 'MASTER', 'A')).toBeNull();
    const cdr = championDetailResponse(champ);
    const cde = c.setChampionDetail('kr', 'MASTER', 'A', cdr);
    expect(c.getChampionDetail(' kr ', 'MASTER', 'A')).toBe(cde);
    expect(c.getChampionDetail('kr', 'MASTER', 'B')).toBeNull();
    expect(c.getChampionDetail('kr', undefined, 'A')).toBeNull();

    expect(c.getAugments()).toBeNull();
    const ar = augmentsResponse();
    const ae = c.setAugments(ar);
    expect(c.getAugments()).toBe(ae);
    expect(ae.response).toBe(ar);

    expect(c.getItemsGuide()).toBeNull();
    const igr = itemsGuideResponse([makeItem('I')]);
    const ige = c.setItemsGuide(igr);
    expect(c.getItemsGuide()).toBe(ige);
    expect(ige.response).toBe(igr);

    expect(c.getItemStats()).toBeNull();
    const isr = itemStatsResponse();
    const ise = c.setItemStats({ region: 'na', tier: 'MASTER' }, isr);
    expect(c.getItemStats({ region: ' na ', tier: ' MASTER ' })).toBe(ise);
    expect(c.getItemStats()).toBeNull();
    expect(c.getItemStats({ region: 'na' })).toBeNull();
  });

  it('clearCache 清空所有数据缓存', () => {
    const c = createDataCache();
    c.setComps(undefined, compsResponse());
    c.setCompDetail(undefined, 'd', compDetailResponse('d'));
    c.setChampions('global', championsResponse([makeChampion('A')]));
    c.setChampionDetail('global', 'PLATINUM+', 'A', championDetailResponse(makeChampion('A')));
    c.setAugments(augmentsResponse());
    c.setItemsGuide(itemsGuideResponse([makeItem('I')], [makeItem('I')]));
    c.setItemStats(undefined, itemStatsResponse());
    c.clearCache();
    expect(c.getComps()).toBeNull();
    expect(c.getCompDetail(undefined, 'd')).toBeNull();
    expect(c.getChampions('global')).toBeNull();
    expect(c.getChampionDetail('global', 'PLATINUM+', 'A')).toBeNull();
    expect(c.getAugments()).toBeNull();
    expect(c.getItemsGuide()).toBeNull();
    expect(c.getItemStats()).toBeNull();
    expect(c.lookupChampion('A')).toBeNull();
    expect(c.lookupItem('I')).toBeNull();
  });
});

describe('lookupChampion / lookupItem', () => {
  it('lookupChampion 扫描多 region 列表（首个命中）并回退详情缓存', () => {
    const c = createDataCache();
    expect(c.lookupChampion('')).toBeNull();
    expect(c.lookupChampion(null)).toBeNull();
    expect(c.lookupChampion(undefined)).toBeNull();
    expect(c.lookupChampion('X')).toBeNull();
    const a1 = makeChampion('A', { name: '一区A' });
    const a2 = makeChampion('A', { name: '二区A' });
    const b1 = makeChampion('B');
    c.setChampions('global', championsResponse([a1, b1]));
    c.setChampions('kr', championsResponse([a2]));
    expect(c.lookupChampion('A')).toBe(a1);
    expect(c.lookupChampion('B')).toBe(b1);
    expect(c.lookupChampion('C')).toBeNull();

    const cDetail = makeChampion('C', { name: '详情C' });
    c.setChampionDetail('global', 'PLATINUM+', 'C', championDetailResponse(cDetail));
    expect(c.lookupChampion('C')).toBe(cDetail);

    const aDetail = makeChampion('A', { name: '详情A' });
    c.setChampionDetail('global', 'PLATINUM+', 'A', championDetailResponse(aDetail));
    expect(c.lookupChampion('A')).toBe(a1);
  });

  it('lookupItem 依次查 items 与 components', () => {
    const c = createDataCache();
    expect(c.lookupItem('')).toBeNull();
    expect(c.lookupItem(null)).toBeNull();
    expect(c.lookupItem('X')).toBeNull();
    const comp = makeItem('COMP', { category: 'component' });
    const core = makeItem('CORE', { category: 'core' });
    const dupItems = makeItem('DUP', { name: 'from-items' });
    const dupComponents = makeItem('DUP', { name: 'from-components' });
    c.setItemsGuide(itemsGuideResponse([core, dupItems], [comp, dupComponents]));
    expect(c.lookupItem('CORE')).toBe(core);
    expect(c.lookupItem('COMP')).toBe(comp);
    expect(c.lookupItem('DUP')).toBe(dupItems);
    expect(c.lookupItem('MISSING')).toBeNull();
  });

  it('dataCache 单例可读写并可清空', () => {
    dataCache.clearCache();
    expect(dataCache.getAugments()).toBeNull();
    const entry = dataCache.setAugments(augmentsResponse());
    expect(dataCache.getAugments()).toBe(entry);
    dataCache.clearCache();
    expect(dataCache.getAugments()).toBeNull();
  });
});
