import type {
  CacheInfo,
  Champion,
  ChampionStats,
  Item,
  ItemDetailChampion,
  ItemDetailResponse,
  ItemRef,
  ItemStat,
  ItemStatChampion,
  ItemsGuideResponse,
  ItemStatsResponse,
} from '../../../types';
import { dataCache } from '../../../lib/dataCache';

export function json<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value));
}

export function makeRef(key: string, name: string, imageUrl?: string): ItemRef {
  return { key, name, imageUrl: imageUrl ?? `https://img.test/${key}.png` };
}

export function makeItem(overrides: Partial<Item> = {}): Item {
  const key = overrides.key ?? 'I_Default';
  return {
    key,
    name: '测试装备',
    imageUrl: `https://img.test/${key}.png`,
    description: '',
    category: 'core',
    components: [],
    isUncraftable: false,
    ...overrides,
  };
}

export function makeComponent(key: string, name: string, overrides: Partial<Item> = {}): Item {
  return makeItem({ key, name, category: 'component', ...overrides });
}

export function makeGuideResponse(overrides: Partial<ItemsGuideResponse> = {}): ItemsGuideResponse {
  const items = overrides.items ?? [];
  const components =
    overrides.components ?? items.filter((it) => it && it.category === 'component' && it.key);
  return {
    items,
    components,
    meta: overrides.meta ?? {
      patch: '19.2',
      version: '19.2',
      updatedAt: '2026-12-17T08:00:00.000Z',
    },
    cache: overrides.cache ?? { fromCache: false, cachedAt: '2026-12-17T08:05:00.000Z' },
  };
}

export function makeStatChampion(overrides: Partial<ItemStatChampion> = {}): ItemStatChampion {
  return {
    key: 'CH1',
    characterId: 'CH1',
    totalCount: 100,
    winCount: 10,
    top4Count: 50,
    avgPlacement: 4.2,
    winRate: 0.1,
    top4Rate: 0.5,
    ...overrides,
  };
}

export function makeStat(overrides: Partial<ItemStat> = {}): ItemStat {
  const key = overrides.key ?? 'S_Default';
  return {
    key,
    name: '测试成装',
    imageUrl: `https://img.test/${key}.png`,
    category: 'core',
    totalCount: 100,
    winCount: 10,
    top4Count: 50,
    avgPlacement: 4.2,
    winRate: 0.1,
    top4Rate: 0.5,
    champions: [],
    ...overrides,
  };
}

export function makeStatsResponse(
  items: ItemStat[] = [],
  overrides: Partial<Omit<ItemStatsResponse, 'items'>> = {},
): ItemStatsResponse {
  return {
    items,
    meta: overrides.meta ?? { version: '19.2', region: 'global', tier: 'PLATINUM+', season: 19 },
    cache: overrides.cache ?? { fromCache: false, cachedAt: '2026-12-17T08:05:00.000Z' },
  };
}

export function makeDetailChampion(overrides: Partial<ItemDetailChampion> = {}): ItemDetailChampion {
  const key = overrides.key ?? overrides.characterId ?? 'CH1';
  return {
    key,
    characterId: overrides.characterId ?? key,
    name: '',
    imageUrl: '',
    totalCount: 100,
    winCount: 10,
    top4Count: 50,
    avgPlacement: 4.2,
    winRate: 0.1,
    top4Rate: 0.5,
    ...overrides,
  };
}

export interface ItemDetailOverrides {
  item?: Partial<ItemDetailResponse['item']>;
  stats?: Partial<ItemDetailResponse['stats']>;
  champions?: ItemDetailChampion[];
  meta?: Partial<ItemDetailResponse['meta']>;
  cache?: Partial<CacheInfo>;
}

export function makeItemDetailResponse(
  itemKey = 'I_Default',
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
      totalCount: 100,
      winCount: 10,
      top4Count: 50,
      avgPlacement: 4.2,
      winRate: 0.1,
      top4Rate: 0.5,
      ...(overrides.stats ?? {}),
    },
    champions: overrides.champions ?? [],
    meta: {
      version: '19.1c',
      region: 'global',
      tier: 'PLATINUM+',
      season: 19,
      ...(overrides.meta ?? {}),
    },
    cache: {
      fromCache: false,
      cachedAt: '2026-12-17T08:05:00.000Z',
      ...(overrides.cache ?? {}),
    },
  };
}

export function makeChampion(overrides: Partial<Champion> = {}): Champion {
  const key = overrides.key ?? 'CH1';
  const stats: ChampionStats = {
    totalCount: 500,
    winCount: 50,
    top4Count: 250,
    avgPlacement: 4.2,
    winRate: 0.1,
    top4Rate: 0.5,
    ...(overrides.stats ?? {}),
  };
  return {
    key,
    name: '测试英雄',
    cost: 3,
    imageUrl: `https://img.test/${key}.png`,
    traits: [{ key: 'T1', name: '测试羁绊' }],
    ability: { name: '', description: '', imageUrl: '' },
    role: '',
    unlock: [],
    ...overrides,
    stats,
  };
}

export interface StandardGuide {
  response: ItemsGuideResponse;
  components: Item[];
  items: Item[];
  sword: Item;
  rod: Item;
  armor: Item;
  gun: Item;
  ie: Item;
  rab: Item;
  guinsoo: Item;
  artifact: Item;
  radiant: Item;
  emblem: Item;
  support: Item;
  noRecipe: Item;
  unc: Item;
  weird: Item;
}

/** 标准测试图鉴：3 散件 + 5 件可合成成装（含双同散件 / 两件组合 / 未知类别）+ 6 件不可合成或无配方装备。 */
export function makeStandardGuide(overrides: Partial<ItemsGuideResponse> = {}): StandardGuide {
  const sword = makeComponent('C_Sword', '大剑');
  const rod = makeComponent('C_Rod', '大棒');
  const armor = makeComponent('C_Armor', '锁子甲');
  const ref = (it: Item) => makeRef(it.key, it.name);
  const ie = makeItem({
    key: 'F_IE',
    name: '无尽之刃',
    category: 'core',
    components: [ref(sword), ref(sword)],
    description: '造成 %i:scaleAD% 伤害，忽略%i:nope%此处',
  });
  const gun = makeItem({
    key: 'F_Gun',
    name: '海克斯枪刃',
    category: 'core',
    components: [ref(sword), ref(rod)],
    description: '基础描述',
  });
  const rab = makeItem({
    key: 'F_Rab',
    name: '灭世者之帽',
    category: 'core',
    components: [ref(rod), ref(rod)],
  });
  const guinsoo = makeItem({
    key: 'F_Guinsoo',
    name: '鬼索的狂暴之刃',
    category: 'core',
    components: [ref(rod), ref(armor)],
  });
  const artifact = makeItem({ key: 'F_Artifact', name: '收集者', category: 'artifact', components: [] });
  const radiant = makeItem({ key: 'F_Radiant', name: '黎明核心', category: 'radiant', components: [] });
  const emblem = makeItem({
    key: 'F_Emblem',
    name: '法师纹章',
    category: 'emblem',
    components: [],
    isUncraftable: true,
  });
  const support = makeItem({ key: 'F_Support', name: '军团圣盾', category: 'support', components: [] });
  const noRecipe = makeItem({ key: 'F_NoRecipe', name: '无配方核心', category: 'core', components: [] });
  const unc = makeItem({
    key: 'F_Unc',
    name: '禁忌雕像',
    category: 'artifact',
    components: [],
    isUncraftable: true,
  });
  const weird = makeItem({
    key: 'F_Weird',
    name: '神秘装备',
    category: 'weird',
    components: [ref(armor), ref(armor)],
  });
  const components = [sword, rod, armor];
  const items = [
    sword,
    rod,
    armor,
    ie,
    gun,
    rab,
    guinsoo,
    artifact,
    radiant,
    emblem,
    support,
    noRecipe,
    unc,
    weird,
  ];
  const response = makeGuideResponse({ items, components, ...overrides });
  return {
    response,
    components,
    items,
    sword,
    rod,
    armor,
    gun,
    ie,
    rab,
    guinsoo,
    artifact,
    radiant,
    emblem,
    support,
    noRecipe,
    unc,
    weird,
  };
}

export function seedChampionCache(champions: Champion[]): void {
  const cache: CacheInfo = { fromCache: false, cachedAt: null };
  dataCache.setChampions('global', {
    champions,
    meta: {
      patch: '19.2',
      version: '19.2',
      region: 'global',
      updatedAt: '2026-12-17T08:00:00.000Z',
    },
    cache,
  });
}
