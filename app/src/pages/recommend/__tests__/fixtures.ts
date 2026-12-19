import { createElement } from 'react';
import { act, render } from '@testing-library/react';
import type {
  CacheInfo,
  Champion,
  ChampionMeta,
  ChampionsResponse,
  Comp,
  CompsMeta,
  CompsResponse,
  Item,
  ItemDetailChampion,
  ItemDetailResponse,
  ItemsGuideResponse,
  SimpleMeta,
  Unit,
} from '../../../types';
import type { PageParams } from '../../../shell/nav';
import { FiltersProvider } from '../../../state/filters/FiltersProvider';
import { ShellProvider, useShell } from '../../../state/shell/ShellProvider';
import type { ShellContextValue } from '../../../state/shell/ShellProvider';
import { ToastProvider } from '../../../state/toast/ToastProvider';
import { RecommendPage } from '../RecommendPage';

export const SIMPLE_META: SimpleMeta = {
  patch: '19.2',
  version: '19.2',
  updatedAt: '2026-12-17T00:00:00.000Z',
};

export const CACHE_LIVE: CacheInfo = {
  fromCache: false,
  cachedAt: '2026-12-17T08:00:00.000Z',
};

export const CHAMPION_META: ChampionMeta = {
  patch: '19.2',
  version: '19.2',
  region: 'global',
  updatedAt: '2026-12-17T00:00:00.000Z',
};

export const COMPS_META: CompsMeta = {
  patch: '19.2',
  artifactVersion: 'set19-v1',
  runId: 'run-1',
  updatedAt: '2026-12-17T00:00:00.000Z',
  region: 'global',
  tier: 'PLATINUM+',
  window: '72',
  gameCount: 4321,
  newPatchAnalyzing: false,
};

export function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    key: 'SWORD',
    name: '暴风大剑',
    imageUrl: 'https://img.test/sword.png',
    description: '',
    category: 'component',
    components: [],
    isUncraftable: false,
    ...overrides,
  };
}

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

export function makeComp(overrides: Partial<Comp> = {}): Comp {
  return {
    id: 'comp-1',
    name: '测试阵容',
    tier: 'A',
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
    units: [],
    flexUnits: [],
    traits: [],
    requirementBadges: [],
    ...overrides,
  };
}

export function makeChampion(overrides: Partial<Champion> = {}): Champion {
  return {
    key: 'CH1',
    name: '阿狸',
    cost: 3,
    imageUrl: 'https://img.test/ch1.png',
    traits: [{ key: 'T1', name: '法师', imageUrl: 'https://img.test/t1.png' }],
    stats: {
      totalCount: 500,
      winCount: 50,
      top4Count: 250,
      avgPlacement: 4.2,
      winRate: 0.1,
      top4Rate: 0.5,
    },
    ability: { name: '', description: '', imageUrl: '' },
    role: 'carry',
    unlock: [],
    ...overrides,
  };
}

export function makeDetailChampion(
  characterId: string,
  overrides: Partial<ItemDetailChampion> = {},
): ItemDetailChampion {
  return {
    key: characterId,
    characterId,
    name: '',
    imageUrl: '',
    totalCount: 100,
    winCount: 15,
    top4Count: 55,
    avgPlacement: 4.2,
    winRate: 0.15,
    top4Rate: 0.55,
    ...overrides,
  };
}

export function makeItemsResponse(items: Item[], components?: Item[]): ItemsGuideResponse {
  return {
    items,
    components: components ?? items.filter((it) => it.category === 'component'),
    meta: SIMPLE_META,
    cache: CACHE_LIVE,
  };
}

export function makeCompsResponse(comps: Comp[]): CompsResponse {
  return { comps, meta: COMPS_META, cache: CACHE_LIVE };
}

export function makeChampionsResponse(champions: Champion[]): ChampionsResponse {
  return { champions, meta: CHAMPION_META, cache: CACHE_LIVE };
}

export interface ItemDetailOverrides {
  item?: Partial<ItemDetailResponse['item']>;
  stats?: Partial<ItemDetailResponse['stats']>;
  meta?: Partial<ItemDetailResponse['meta']>;
  cache?: Partial<CacheInfo>;
}

export function makeItemDetailResponse(
  itemKey: string,
  champions: ItemDetailChampion[],
  overrides: ItemDetailOverrides = {},
): ItemDetailResponse {
  return {
    itemKey,
    item: {
      key: itemKey,
      name: '测试装备',
      imageUrl: `https://img.test/${itemKey}.png`,
      description: '测试描述',
      category: 'core',
      components: [],
      effects: null,
      statDescription: '',
      ...(overrides.item ?? {}),
    },
    stats: {
      totalCount: 500,
      winCount: 80,
      top4Count: 300,
      avgPlacement: 4.05,
      winRate: 0.16,
      top4Rate: 0.6,
      ...(overrides.stats ?? {}),
    },
    champions,
    meta: {
      version: '19.1c',
      region: 'global',
      tier: 'ALL',
      season: 19,
      ...(overrides.meta ?? {}),
    },
    cache: {
      fromCache: false,
      cachedAt: '2026-12-17T08:00:00.000Z',
      ...(overrides.cache ?? {}),
    },
  };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export async function flush(times = 5): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

export interface ShellBox {
  current: ShellContextValue | null;
}

function ShellProbe({ box }: { box: ShellBox }) {
  box.current = useShell();
  return null;
}

export function renderRecommendPage(params: PageParams = {}) {
  const shellBox: ShellBox = { current: null };
  const utils = render(
    createElement(
      ToastProvider,
      null,
      createElement(
        FiltersProvider,
        null,
        createElement(
          ShellProvider,
          null,
          createElement(ShellProbe, { box: shellBox }),
          createElement(RecommendPage, { params }),
        ),
      ),
    ),
  );
  return { ...utils, shellBox };
}
