import type {
  Champion,
  ChampionStats,
  Comp,
  ItemBuild,
  ItemDetailChampion,
  Positioning,
  Trait,
  Unit,
} from '../../types';

export function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    key: 'U1',
    name: '测试英雄',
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

export function makeChampionStats(overrides: Partial<ChampionStats> = {}): ChampionStats {
  return {
    totalCount: 500,
    winCount: 50,
    top4Count: 250,
    avgPlacement: 4.2,
    winRate: 0.1,
    top4Rate: 0.5,
    ...overrides,
  };
}

export function makeChampion(overrides: Partial<Champion> = {}): Champion {
  return {
    key: 'CH1',
    name: '测试英雄',
    cost: 3,
    imageUrl: 'https://img.test/c1.png',
    traits: [{ key: 'T1', name: '测试羁绊', imageUrl: 'https://img.test/t1.png' }],
    stats: makeChampionStats(),
    ability: { name: '', description: '', imageUrl: '' },
    role: 'carry',
    unlock: [],
    ...overrides,
  };
}

export function makePositioning(overrides: Partial<Positioning> = {}): Positioning {
  return { available: true, columns: 7, rows: 4, units: [], ...overrides };
}

export function makeBuild(overrides: Partial<ItemBuild> = {}): ItemBuild {
  return {
    items: [{ key: 'I1', name: '无尽之刃', imageUrl: 'https://img.test/i1.png', category: 'core' }],
    itemCount: 100,
    totalChampionCount: 400,
    totalCount: 100,
    winCount: 15,
    top4Count: 55,
    avgPlacement: 4.1,
    winRate: 0.15,
    top4Rate: 0.55,
    ...overrides,
  };
}

export function makeMcpEntry(overrides: Partial<ItemDetailChampion> = {}): ItemDetailChampion {
  const characterId = overrides.characterId ?? 'CH1';
  return {
    key: characterId,
    characterId,
    name: '',
    imageUrl: '',
    totalCount: 1234,
    winCount: 150,
    top4Count: 600,
    winRate: 0.12,
    top4Rate: 0.48,
    avgPlacement: 4.35,
    ...overrides,
  };
}

/** 测试用缓存 meta/cache（形状满足 ChampionsResponse）。 */
export const META = {
  patch: '19.2',
  version: '19.2',
  region: 'global',
  updatedAt: '2026-12-17T00:00:00.000Z',
  artifactVersion: null,
  runId: null,
  tier: 'PLATINUM+',
  window: '72',
  gameCount: null,
  newPatchAnalyzing: false,
};
