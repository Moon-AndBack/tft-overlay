import type {
  CacheInfo,
  Champion,
  ChampionDetailResponse,
  ChampionMeta,
  ChampionStats,
  ChampionsResponse,
  Comp,
  CompsMeta,
  CompsResponse,
  ItemBuild,
  ItemBuildItem,
  Trait,
  Unit,
} from '../../../types';

export const CACHE: CacheInfo = { fromCache: false, cachedAt: null };

export const META: ChampionMeta = {
  patch: '19.2',
  version: '19.2',
  region: 'global',
  updatedAt: '2026-12-17T00:00:00.000Z',
};

export const COMPS_META: CompsMeta = {
  patch: '19.2',
  artifactVersion: 'set19-v48',
  runId: '20261216T201110Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
  region: 'global',
  tier: 'PLATINUM+',
  window: '72',
  gameCount: 5000,
  newPatchAnalyzing: false,
};

export function makeStats(overrides: Partial<ChampionStats> = {}): ChampionStats {
  return {
    totalCount: 100,
    winCount: 10,
    top4Count: 50,
    avgPlacement: 4.2,
    winRate: 0.1,
    top4Rate: 0.5,
    ...overrides,
  };
}

export function makeChampion(overrides: Partial<Champion> = {}): Champion {
  return {
    key: 'CH_A',
    name: '阿狸',
    cost: 3,
    imageUrl: 'https://img.test/a.png',
    traits: [{ key: 'T1', name: '法师', imageUrl: 'https://img.test/t1.png' }],
    stats: makeStats(),
    ability: { name: '欺诈宝珠', description: '造成 %i:scaleAP% 伤害', imageUrl: 'https://img.test/ab.png' },
    role: 'carry',
    unlock: [],
    ...overrides,
  };
}

export function makeChampionListResponse(
  champions: Champion[],
  overrides: Partial<ChampionsResponse> = {},
): ChampionsResponse {
  return { champions, meta: META, cache: CACHE, ...overrides };
}

export function makeBuildItem(overrides: Partial<ItemBuildItem> = {}): ItemBuildItem {
  return {
    key: 'I1',
    name: '无尽之刃',
    imageUrl: 'https://img.test/i1.png',
    category: 'core',
    ...overrides,
  };
}

export function makeBuild(overrides: Partial<ItemBuild> = {}): ItemBuild {
  return {
    items: [
      makeBuildItem({ key: 'I1', name: '无尽之刃' }),
      makeBuildItem({ key: 'I2', name: '珠光护手' }),
      makeBuildItem({ key: 'I3', name: '灭世者的死亡之帽' }),
    ],
    itemCount: 120,
    totalChampionCount: 400,
    totalCount: 120,
    winCount: 18,
    top4Count: 60,
    avgPlacement: 4.31,
    winRate: 0.15,
    top4Rate: 0.5,
    ...overrides,
  };
}

export function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    key: 'U1',
    name: '测试单位',
    imageUrl: 'https://img.test/u1.png',
    cost: 3,
    items: [],
    star: 2,
    role: 'carry',
    isCore: false,
    priority: null,
    unlock: [],
    ...overrides,
  };
}

export function makeTrait(overrides: Partial<Trait> = {}): Trait {
  return {
    key: 'T1',
    name: '测试羁绊',
    imageUrl: 'https://img.test/t1.png',
    count: 4,
    style: 'gold',
    description: '',
    levels: [],
    ...overrides,
  };
}

export function makeComp(overrides: Partial<Comp> = {}): Comp {
  return {
    id: 'comp-1',
    name: '测试阵容',
    tier: 'S',
    rank: 1,
    stats: {
      avgPlacement: 4.12,
      winRate: 0.15,
      top2Rate: 0.3,
      top4Rate: 0.52,
      pickRate: 0.08,
      count: 1234,
      score: 9.5,
    },
    cost: 24,
    level: 9,
    isReroll: false,
    difficulty: 2,
    teamCode: '',
    units: [makeUnit()],
    flexUnits: [],
    traits: [makeTrait()],
    requirementBadges: [],
    ...overrides,
  };
}

export function makeCompsResponse(comps: Comp[], overrides: Partial<CompsResponse> = {}): CompsResponse {
  return { comps, meta: COMPS_META, cache: CACHE, ...overrides };
}

export function makeDetailResponse(
  champion: Champion,
  overrides: Partial<ChampionDetailResponse> = {},
): ChampionDetailResponse {
  return {
    champion,
    stats: champion.stats,
    builds: [makeBuild()],
    singleItems: [makeBuild({ items: [makeBuildItem()], itemCount: 130 })],
    meta: META,
    cache: CACHE,
    ...overrides,
  };
}

/** JSON 往返构造（用于模拟接口返回 null 等非法响应）。 */
export function json<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
