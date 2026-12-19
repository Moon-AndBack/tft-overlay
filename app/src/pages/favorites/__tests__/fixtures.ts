import type {
  Comp,
  CompDetailResponse,
  CompStats,
  FavoriteEntry,
  Positioning,
  Trait,
  Unit,
} from '../../../types';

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

export function makeStats(overrides: Partial<CompStats> = {}): CompStats {
  return {
    avgPlacement: 4.12,
    winRate: 0.15,
    top2Rate: 0.3,
    top4Rate: 0.52,
    pickRate: 0.08,
    count: 1234,
    score: 9.5,
    ...overrides,
  };
}

export function makeComp(overrides: Partial<Comp> = {}): Comp {
  return {
    id: 'comp-1',
    name: '测试阵容',
    tier: 'S',
    rank: 1,
    stats: makeStats(),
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

export function makeEntry(comp: Comp, savedAt = '2026-12-17T08:00:00.000Z'): FavoriteEntry {
  return { comp, savedAt };
}

export function makePositioning(overrides: Partial<Positioning> = {}): Positioning {
  return { available: true, columns: 7, rows: 4, units: [], ...overrides };
}

export function makeDetailResponse(
  comp: Comp,
  overrides: Partial<CompDetailResponse> = {},
): CompDetailResponse {
  return {
    comp,
    positioning: makePositioning({
      units: [
        {
          championKey: 'U1',
          name: '测试英雄',
          cell: 0,
          concentration: 1,
          sampleN: 12,
          cost: 3,
          unlock: [],
        },
      ],
    }),
    meta: {
      patch: '19.2',
      artifactVersion: null,
      runId: null,
      updatedAt: '2026-12-17T00:00:00.000Z',
      region: 'global',
      tier: 'PLATINUM+',
      window: '72',
      gameCount: 100,
      newPatchAnalyzing: false,
    },
    cache: { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' },
    ...overrides,
  };
}
