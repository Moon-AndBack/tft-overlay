import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { dataCache } from '../../lib/dataCache';
import type {
  Augment,
  AugmentsResponse,
  CacheInfo,
  Champion,
  ChampionDetailResponse,
  ChampionMeta,
  ChampionsResponse,
  Comp,
  CompDetailResponse,
  CompsMeta,
  CompsResponse,
  FavoriteEntry,
  Item,
  ItemDetailResponse,
  ItemsGuideResponse,
  ItemStatsResponse,
  SimpleMeta,
} from '../../types';
import App from '../../App';
import { selectValue } from '../../test/select';

vi.mock('../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api')>();
  return {
    ...actual,
    getWindow: vi.fn(() => null),
    innerLogicalSize: vi.fn(async () => null),
    setSizeLogical: vi.fn(async () => undefined),
    setMinSizeLogical: vi.fn(async () => undefined),
    closeWindow: vi.fn(async () => undefined),
    isAlwaysOnTopWindow: vi.fn(async () => true),
    setAlwaysOnTopWindow: vi.fn(async () => undefined),
    settingsGet: vi.fn(),
    settingsSet: vi.fn(),
    setTrayEnabled: vi.fn(),
    enterPeek: vi.fn(),
    comps: vi.fn(),
    compDetail: vi.fn(),
    champions: vi.fn(),
    championDetail: vi.fn(),
    augments: vi.fn(),
    itemsGuide: vi.fn(),
    itemStats: vi.fn(),
    itemDetail: vi.fn(),
    favoritesList: vi.fn(),
    favoritesSave: vi.fn(),
    favoritesRemove: vi.fn(),
  };
});

const CACHE: CacheInfo = { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' };
const SIMPLE_META: SimpleMeta = {
  patch: '19.2',
  version: '19.2',
  updatedAt: '2026-12-17T00:00:00.000Z',
};
const COMPS_META: CompsMeta = {
  patch: '19.2',
  artifactVersion: 'set19-v48',
  runId: 'run-20261217',
  updatedAt: '2026-12-17T00:00:00.000Z',
  region: 'global',
  tier: 'PLATINUM+',
  window: '72',
  gameCount: 12345,
  newPatchAnalyzing: false,
};
const CHAMPION_META: ChampionMeta = {
  patch: '19.2',
  version: '19.2',
  region: 'global',
  updatedAt: '2026-12-17T00:00:00.000Z',
};

const COMP: Comp = {
  id: 'comp-1',
  name: '测试阵容·法师阿狸',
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
  units: [
    {
      key: 'CH_A',
      name: '阿狸',
      imageUrl: '',
      cost: 3,
      items: [],
      star: 2,
      role: 'carry',
      isCore: true,
      priority: null,
      unlock: [],
    },
  ],
  flexUnits: [],
  traits: [{ key: 'T1', name: '法师', imageUrl: '', count: 2, style: 'gold', description: '', levels: [] }],
  requirementBadges: [],
};

const CHAMPION: Champion = {
  key: 'CH_A',
  name: '阿狸',
  cost: 3,
  imageUrl: '',
  traits: [{ key: 'T1', name: '法师' }],
  stats: {
    totalCount: 100,
    winCount: 10,
    top4Count: 50,
    avgPlacement: 4.2,
    winRate: 0.1,
    top4Rate: 0.5,
  },
  ability: { name: '欺诈宝珠', description: '造成伤害', imageUrl: '' },
  role: 'carry',
  unlock: [],
};

const AUGMENT: Augment = {
  key: 'aug-1',
  name: '法术风暴',
  description: '获得法强加成',
  imageUrl: '',
  rarity: 'gold',
  opTier: 'OP',
};

const SWORD: Item = {
  key: 'C_Sword',
  name: '暴风大剑',
  imageUrl: '',
  description: '',
  category: 'component',
  components: [],
  isUncraftable: false,
};
const IE: Item = {
  key: 'F_IE',
  name: '无尽之刃',
  imageUrl: '',
  description: '造成伤害',
  category: 'core',
  components: [
    { key: 'C_Sword', name: '暴风大剑', imageUrl: '' },
    { key: 'C_Sword', name: '暴风大剑', imageUrl: '' },
  ],
  isUncraftable: false,
};

const FAVORITE: FavoriteEntry = { comp: COMP, savedAt: '2026-12-17T08:00:00.000Z' };

const COMPS_RESPONSE: CompsResponse = { comps: [COMP], meta: COMPS_META, cache: CACHE };
const COMP_DETAIL_RESPONSE: CompDetailResponse = {
  comp: COMP,
  positioning: { available: false, columns: 7, rows: 4, units: [] },
  meta: COMPS_META,
  cache: CACHE,
};
const CHAMPIONS_RESPONSE: ChampionsResponse = {
  champions: [CHAMPION],
  meta: CHAMPION_META,
  cache: CACHE,
};
const CHAMPION_DETAIL_RESPONSE: ChampionDetailResponse = {
  champion: CHAMPION,
  stats: CHAMPION.stats,
  builds: [],
  singleItems: [],
  meta: CHAMPION_META,
  cache: CACHE,
};
const AUGMENTS_RESPONSE: AugmentsResponse = {
  augments: [AUGMENT],
  meta: SIMPLE_META,
  cache: CACHE,
};
const ITEMS_GUIDE_RESPONSE: ItemsGuideResponse = {
  items: [SWORD, IE],
  components: [SWORD],
  meta: SIMPLE_META,
  cache: CACHE,
};
const ITEM_STATS_RESPONSE: ItemStatsResponse = {
  items: [
    {
      key: 'F_IE',
      name: '无尽之刃',
      imageUrl: '',
      category: 'core',
      totalCount: 100,
      winCount: 10,
      top4Count: 50,
      avgPlacement: 4.2,
      winRate: 0.1,
      top4Rate: 0.5,
      champions: [],
    },
  ],
  meta: { version: '19.2', region: 'global', tier: 'PLATINUM+', season: 19 },
  cache: CACHE,
};
const ITEM_DETAIL_RESPONSE: ItemDetailResponse = {
  itemKey: 'F_IE',
  item: { key: 'F_IE', name: '无尽之刃', imageUrl: '', description: '造成伤害', category: 'core', components: [], effects: null, statDescription: '' },
  stats: { totalCount: 100, winCount: 10, top4Count: 50, avgPlacement: 4.2, winRate: 0.1, top4Rate: 0.5 },
  champions: [
    { key: 'CH_A', characterId: 'CH_A', name: '阿狸', imageUrl: '', totalCount: 100, winCount: 10, top4Count: 50, avgPlacement: 4.2, winRate: 0.1, top4Rate: 0.5 },
  ],
  meta: { version: '19.2', region: 'global', tier: 'PLATINUM+', season: 19 },
  cache: CACHE,
};

/** 最小 mock 数据：覆盖窗口 API、数据看板命令（含装备详情）与收藏命令，避免真实 IPC/网络。 */
function setupApiMocks(): void {
  vi.mocked(api.getWindow).mockReturnValue(null);
  vi.mocked(api.innerLogicalSize).mockResolvedValue(null);
  vi.mocked(api.setSizeLogical).mockResolvedValue(undefined);
  vi.mocked(api.setMinSizeLogical).mockResolvedValue(undefined);
  vi.mocked(api.closeWindow).mockResolvedValue(undefined);
  vi.mocked(api.isAlwaysOnTopWindow).mockResolvedValue(true);
  vi.mocked(api.setAlwaysOnTopWindow).mockResolvedValue(undefined);
  vi.mocked(api.settingsGet).mockResolvedValue(null);
  vi.mocked(api.settingsSet).mockResolvedValue(undefined);
  vi.mocked(api.setTrayEnabled).mockResolvedValue(undefined);
  vi.mocked(api.enterPeek).mockResolvedValue(undefined);
  vi.mocked(api.comps).mockResolvedValue(COMPS_RESPONSE);
  vi.mocked(api.compDetail).mockResolvedValue(COMP_DETAIL_RESPONSE);
  vi.mocked(api.champions).mockResolvedValue(CHAMPIONS_RESPONSE);
  vi.mocked(api.championDetail).mockResolvedValue(CHAMPION_DETAIL_RESPONSE);
  vi.mocked(api.augments).mockResolvedValue(AUGMENTS_RESPONSE);
  vi.mocked(api.itemsGuide).mockResolvedValue(ITEMS_GUIDE_RESPONSE);
  vi.mocked(api.itemStats).mockResolvedValue(ITEM_STATS_RESPONSE);
  vi.mocked(api.itemDetail).mockResolvedValue(ITEM_DETAIL_RESPONSE);
  vi.mocked(api.favoritesList).mockResolvedValue({ favorites: [FAVORITE] });
  vi.mocked(api.favoritesSave).mockResolvedValue({ favorites: [FAVORITE] });
  vi.mocked(api.favoritesRemove).mockResolvedValue({ favorites: [] });
}

async function flush(times = 6): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

function navTabs(): HTMLElement[] {
  return within(screen.getByRole('navigation', { name: '页面导航' })).getAllByRole('tab');
}

beforeEach(() => {
  vi.resetAllMocks();
  dataCache.clearCache();
  setupApiMocks();
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  document.body.classList.remove('is-browser', 'is-collapsed', 'has-compare-bar');
  dataCache.clearCache();
});

describe('App 集成：真实页面与壳', () => {
  it('默认落在真实阵容页：6 个 tab、工具栏/搜索/筛选、加载后显示数据、降级横幅与 is-browser', async () => {
    const { container } = render(<App />);

    const tabs = navTabs();
    expect(tabs).toHaveLength(6);
    expect(tabs.map((tab) => tab.getAttribute('data-page-id'))).toEqual([
      'comps',
      'champions',
      'augments',
      'items',
      'recommend',
      'favorites',
    ]);
    expect(tabs.map((tab) => tab.getAttribute('title'))).toEqual([
      '阵容',
      '英雄',
      '强化符文',
      '装备',
      '搭配推荐',
      '收藏对比',
    ]);
    expect(tabs[0]).toHaveClass('is-active');
    expect(tabs[0]).toHaveAttribute('aria-current', 'page');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    const app = container.querySelector('#app.app');
    expect(app).not.toBeNull();
    expect(container.querySelector('header.titlebar')).not.toBeNull();
    expect(container.querySelector('main.app-main #page-root')).not.toBeNull();

    expect(screen.getByText('正在加载阵容数据…')).toBeInTheDocument();
    await screen.findByText('测试阵容·法师阿狸');
    expect(api.comps).toHaveBeenCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });

    const page = container.querySelector('#page-root .page.comps-page');
    expect(page).not.toBeNull();
    expect(page?.querySelector('.comps-toolbar')).not.toBeNull();
    expect(page?.querySelector('.page-scroll .comps-content')).not.toBeNull();
    expect(screen.getByRole('searchbox', { name: '搜索阵容' })).toHaveAttribute(
      'placeholder',
      '搜索阵容名、英雄或羁绊…',
    );
    expect(selectValue('段位')).toBe('EMERALD+');
    expect(selectValue('时间窗')).toBe('72');
    expect(selectValue('区域')).toBe('global');
    expect(page?.querySelector('.comp-card .comp-name')?.textContent).toBe('测试阵容·法师阿狸');
    expect(page?.querySelector('.list-summary')).toHaveTextContent('共 1 个阵容 · 按 Tier 分组');
    expect(container.querySelector('#status-indicator')).toHaveAttribute('data-state', 'live');

    const banner = container.querySelector('#tauri-banner');
    expect(banner).not.toBeNull();
    expect(banner).toHaveTextContent('需在 Tauri 应用中运行：请通过 TFT 助手桌面端打开本界面。');
    expect(document.body).toHaveClass('is-browser');
  });

  it('点击 6 个 tab 切换到对应真实页面（真实标题结构/数据/active 状态）', async () => {
    const { container } = render(<App />);
    await screen.findByText('测试阵容·法师阿狸');

    const expectations: Array<{ id: string; verify: () => Promise<void> | void }> = [
      {
        id: 'comps',
        verify: async () => {
          const page = container.querySelector('#page-root .page.comps-page');
          expect(page?.querySelector('.comps-toolbar .filter-bar')).not.toBeNull();
          expect(screen.getByRole('searchbox', { name: '搜索阵容' })).toBeInTheDocument();
          expect(await screen.findByText('测试阵容·法师阿狸')).toBeInTheDocument();
        },
      },
      {
        id: 'champions',
        verify: async () => {
          const page = container.querySelector('#page-root .page.champions-page');
          expect(page).not.toBeNull();
          expect(screen.getByRole('searchbox', { name: '搜索英雄' })).toHaveAttribute(
            'placeholder',
            '搜索英雄名或羁绊…',
          );
          await waitFor(() =>
            expect(page?.querySelector('.champ-card .champ-name')?.textContent).toBe('阿狸'),
          );
          expect(page?.querySelector('.comps-overview')).toHaveTextContent('共 1 名英雄');
        },
      },
      {
        id: 'augments',
        verify: async () => {
          const page = container.querySelector('#page-root .page.aug-page');
          expect(page).not.toBeNull();
          expect(screen.getByText('评级说明')).toBeInTheDocument();
          expect(screen.getByRole('searchbox', { name: '搜索强化符文' })).toHaveAttribute(
            'placeholder',
            '搜索符文名称或描述…',
          );
          expect(await screen.findByText('法术风暴')).toBeInTheDocument();
          expect(page?.querySelector('.aug-group')).not.toBeNull();
        },
      },
      {
        id: 'items',
        verify: async () => {
          const page = container.querySelector('#page-root .page.items-page');
          expect(page).not.toBeNull();
          expect(screen.getByRole('searchbox', { name: '搜索装备' })).toHaveAttribute(
            'placeholder',
            '搜索装备名称…',
          );
          expect(await screen.findByText('合成速查')).toBeInTheDocument();
          expect(screen.getByText('全部装备')).toBeInTheDocument();
          const rows = Array.from(page?.querySelectorAll('.item-row-name') ?? []).map(
            (el) => el.textContent,
          );
          expect(rows).toContain('无尽之刃');
          expect(rows).toContain('暴风大剑');
          expect(api.itemStats).not.toHaveBeenCalled();
        },
      },
      {
        id: 'recommend',
        verify: async () => {
          const page = container.querySelector('#page-root .page.rec-page');
          expect(page).not.toBeNull();
          expect(page?.querySelector('.rec-top')).not.toBeNull();
          expect(within(page as HTMLElement).getAllByRole('tab').map((el) => el.textContent)).toEqual([
            '散件合成',
            '阵容匹配',
          ]);
          expect(page?.querySelector('.rec-tab-hint')).toHaveTextContent('散件 → 成装：搭配推荐');
          await waitFor(() =>
            expect(page?.querySelector('.rec-comp-tile .rec-comp-name')?.textContent).toBe('暴风大剑'),
          );
          expect(screen.getByText('你已有的基础散件')).toBeInTheDocument();
        },
      },
      {
        id: 'favorites',
        verify: async () => {
          const page = container.querySelector('#page-root .page.favorites-page');
          expect(page).not.toBeNull();
          expect(screen.getByText('大数据收藏')).toBeInTheDocument();
          expect(screen.getByText('我的创建')).toBeInTheDocument();
          expect(screen.getByRole('button', { name: '阵容对比' })).toBeInTheDocument();
          await waitFor(() =>
            expect(page?.querySelector('.fav-list-summary')).toHaveTextContent('共 1 个收藏'),
          );
          expect(page?.querySelector('.fav-card .comp-name')?.textContent).toBe('测试阵容·法师阿狸');
        },
      },
    ];

    for (const { id, verify } of expectations) {
      const tab = navTabs().find((el) => el.getAttribute('data-page-id') === id);
      expect(tab).toBeDefined();
      fireEvent.click(tab as HTMLElement);
      expect(tab).toHaveClass('is-active');
      expect(tab).toHaveAttribute('aria-selected', 'true');
      expect(tab).toHaveAttribute('aria-current', 'page');
      for (const other of navTabs().filter((el) => el !== tab)) {
        expect(other).toHaveAttribute('aria-selected', 'false');
        expect(other).not.toHaveAttribute('aria-current');
      }
      await verify();
    }
  });

  it('Tauri 运行时不显示 banner 且不加 is-browser', async () => {
    Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
    const { container } = render(<App />);
    await flush();
    expect(container.querySelector('#tauri-banner')).toBeNull();
    expect(document.body).not.toHaveClass('is-browser');
    expect(await screen.findByText('测试阵容·法师阿狸')).toBeInTheDocument();
  });

  it('全局 unhandledrejection / error 监听：提示、忽略资源与 chunk 错误、Tauri 提示触发检查', async () => {
    const { container } = render(<App />);
    await flush();

    const rejection = new Event('unhandledrejection');
    Object.defineProperty(rejection, 'reason', { value: new Error('异步炸了') });
    act(() => {
      window.dispatchEvent(rejection);
    });
    expect(screen.getByText('发生未处理的错误：异步炸了')).toHaveClass('toast-error');

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { message: '脚本炸了' }));
    });
    expect(screen.getByText('脚本错误：脚本炸了')).toHaveClass('toast-error');
    expect(document.querySelectorAll('.toast')).toHaveLength(2);

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { message: 'Loading chunk 5 failed' }));
      window.dispatchEvent(new ErrorEvent('error', { message: 'Failed to fetch' }));
    });
    expect(document.querySelectorAll('.toast')).toHaveLength(2);

    const img = document.createElement('img');
    document.body.appendChild(img);
    act(() => {
      img.dispatchEvent(new ErrorEvent('error', { message: '资源加载失败' }));
    });
    img.remove();
    expect(document.querySelectorAll('.toast')).toHaveLength(2);

    Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
    const needTauri = new Event('unhandledrejection');
    Object.defineProperty(needTauri, 'reason', { value: '需在 Tauri 应用中运行' });
    act(() => {
      window.dispatchEvent(needTauri);
    });
    await flush();
    expect(document.querySelectorAll('.toast')).toHaveLength(2);
    expect(container.querySelector('#tauri-banner')).toBeNull();
    expect(document.body).not.toHaveClass('is-browser');
  });
});
