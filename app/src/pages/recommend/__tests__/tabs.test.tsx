import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  champions as apiChampions,
  comps as apiComps,
  itemDetail as apiItemDetail,
  itemsGuide as apiItemsGuide,
} from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import type { ItemRef } from '../../../types';
import { resolveInitialRecommendTab } from '../RecommendPage';
import {
  CACHE_LIVE,
  COMPS_META,
  deferred,
  flush,
  makeChampion,
  makeChampionsResponse,
  makeComp,
  makeCompsResponse,
  makeItem,
  makeItemsResponse,
  makeDetailChampion,
  makeItemDetailResponse,
  makeUnit,
  renderRecommendPage,
} from './fixtures';

vi.mock('../../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api')>();
  return {
    ...actual,
    itemsGuide: vi.fn(),
    comps: vi.fn(),
    champions: vi.fn(),
    itemDetail: vi.fn(),
  };
});

const itemsGuideMock = vi.mocked(apiItemsGuide);
const compsMock = vi.mocked(apiComps);
const championsMock = vi.mocked(apiChampions);
const itemDetailMock = vi.mocked(apiItemDetail);

const SWORD = makeItem({ key: 'SWORD', name: '暴风大剑', imageUrl: 'https://img.test/sword.png' });
const BOW = makeItem({ key: 'BOW', name: '反曲之弓', imageUrl: 'https://img.test/bow.png' });
const REF_SWORD: ItemRef = { key: 'SWORD', name: '暴风大剑', imageUrl: SWORD.imageUrl };
const REF_BOW: ItemRef = { key: 'BOW', name: '反曲之弓', imageUrl: BOW.imageUrl };
const IE = makeItem({
  key: 'IE',
  name: '无尽之刃',
  imageUrl: 'https://img.test/ie.png',
  category: 'core',
  components: [REF_SWORD, REF_SWORD],
});
const GUIN = makeItem({
  key: 'GUIN',
  name: '鬼索的狂暴之刃',
  imageUrl: 'https://img.test/guin.png',
  category: 'core',
  components: [REF_SWORD, REF_BOW],
});

const AHRI = makeChampion({ key: 'CH1', name: '阿狸', cost: 3, unlock: ['条件A'] });
const GAREN = makeChampion({ key: 'CH2', name: '盖伦', cost: 1, imageUrl: 'https://img.test/garen.png' });

const AHRI_UNIT = makeUnit({ key: 'CH1', name: '阿狸', isCore: true, star: 2 });
const GAREN_UNIT = makeUnit({ key: 'CH2', name: '盖伦', isCore: false, items: [] });
const COMPS = [
  makeComp({
    id: 'comp-1',
    name: '阿狸核心阵',
    tier: 'S',
    rank: 1,
    units: [AHRI_UNIT, GAREN_UNIT],
  }),
];
const ITEMS = [SWORD, BOW, IE, GUIN];

function setupDefaults() {
  itemsGuideMock.mockResolvedValue(makeItemsResponse(ITEMS));
  compsMock.mockResolvedValue(makeCompsResponse(COMPS));
  championsMock.mockResolvedValue(makeChampionsResponse([AHRI, GAREN]));
  itemDetailMock.mockResolvedValue(
    makeItemDetailResponse('IE', [makeDetailChampion('CH1'), makeDetailChampion('CH2')]),
  );
}

function tile(container: HTMLElement, key: string): HTMLButtonElement {
  const el = container.querySelector<HTMLButtonElement>(`.rec-comp-tile[data-key="${key}"]`);
  if (!el) throw new Error(`未找到散件 ${key}`);
  return el;
}

function heroButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('.rec-hero-pick'));
}

beforeEach(() => {
  dataCache.clearCache();
  vi.resetAllMocks();
  setupDefaults();
});

describe('推荐页壳与初始子标签', () => {
  it('resolveInitialRecommendTab 兼容 params.recommend.tab、旧扁平 params.tab 与非法回退 craft', () => {
    expect(resolveInitialRecommendTab({ recommend: { tab: 'match' } })).toBe('match');
    expect(resolveInitialRecommendTab({ tab: 'craft' })).toBe('craft');
    // 旧 'champ' 子标签已移除：视为非法值回退 craft
    expect(resolveInitialRecommendTab({ tab: 'champ' })).toBe('craft');
    expect(resolveInitialRecommendTab(null, undefined, {}, { recommend: { tab: 'bad' } })).toBe('craft');
    expect(resolveInitialRecommendTab({ tab: 'bad' }, { recommend: { tab: 'champ' } })).toBe('craft');
    expect(resolveInitialRecommendTab('bad')).toBe('craft');
  });

  it('渲染固定头部 .rec-top（2 个子标签 + 提示）与 PageScroll > #rec-body', async () => {
    const { container } = renderRecommendPage();
    await flush();
    const top = container.querySelector('.page.rec-page > .rec-top');
    expect(top).not.toBeNull();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['散件合成', '阵容匹配']);
    expect(tabs.map((t) => t.getAttribute('title'))).toEqual([
      '散件 → 成装：搭配推荐',
      '按已有英雄匹配阵容',
    ]);
    expect(container.querySelector('.rec-top .segmented.rec-tabs')).toHaveAttribute('role', 'tablist');
    expect(container.querySelector('.rec-top .rec-tab-hint')).toHaveTextContent('散件 → 成装：搭配推荐');
    expect(container.querySelector('.page.rec-page > .page-scroll > #rec-body.rec-body')).not.toBeNull();
  });
});

describe('跨 tab 会话状态与滚动归零', () => {
  it('craftCounts / 适配英雄展开 / 匹配选择与展开 / 搜索词跨 tab 保留，切 tab 滚动归零且不重复请求', async () => {
    const { container } = renderRecommendPage();
    await flush();
    const scroll = container.querySelector('.page-scroll') as HTMLElement;

    // craft：选 2 把大剑 → 无尽之刃；展开适配英雄并加载
    fireEvent.click(tile(container, 'SWORD'));
    fireEvent.click(tile(container, 'SWORD'));
    expect(container.querySelector('.rec-craft-card .rec-craft-name')).toHaveTextContent('无尽之刃');
    fireEvent.click(container.querySelector('.rec-mcp-toggle') as HTMLButtonElement);
    await flush();
    expect(container.querySelectorAll('.rec-mcp[data-mcp-key="IE"] .rec-mcp-row')).toHaveLength(2);
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
    expect(itemDetailMock).toHaveBeenLastCalledWith('IE', { region: 'global', tier: 'ALL' });
    scroll.scrollTop = 240;

    // → match：滚动归零；加载英雄列表（comps 已在 craft 加载，不重复请求）
    fireEvent.click(screen.getByRole('tab', { name: '阵容匹配' }));
    expect(scroll.scrollTop).toBe(0);
    expect(screen.getByText('按已有英雄匹配阵容')).toBeInTheDocument();
    await flush();
    expect(championsMock).toHaveBeenCalledTimes(1);
    const matchSearch = screen.getByRole('searchbox', { name: '搜索英雄' });
    fireEvent.change(matchSearch, { target: { value: '阿狸' } });
    expect(heroButtons(container)).toHaveLength(1);
    fireEvent.click(heroButtons(container)[0]);
    const card = container.querySelector('.rec-match-card') as HTMLElement;
    expect(card).not.toBeNull();
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-expanded', 'true');
    expect(compsMock).toHaveBeenCalledTimes(1);
    scroll.scrollTop = 90;

    // → craft：滚动归零；计数、卡片、适配英雄展开状态保留且不重新请求
    fireEvent.click(screen.getByRole('tab', { name: '散件合成' }));
    expect(scroll.scrollTop).toBe(0);
    expect(tile(container, 'SWORD').querySelector('.rec-comp-count')).toHaveTextContent('×2');
    expect(tile(container, 'SWORD')).toHaveAttribute('title', '点击 +1（当前 2 件）：暴风大剑');
    expect(container.querySelector('.rec-craft-card .rec-craft-name')).toHaveTextContent('无尽之刃');
    const mcp = container.querySelector('.rec-mcp[data-mcp-key="IE"]') as HTMLElement;
    expect(mcp.querySelector('.rec-mcp-toggle')).toHaveAttribute('aria-expanded', 'true');
    expect(mcp.querySelectorAll('.rec-mcp-row')).toHaveLength(2);
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
    scroll.scrollTop = 70;

    // → match：搜索词/已选/展开保留
    fireEvent.click(screen.getByRole('tab', { name: '阵容匹配' }));
    expect(scroll.scrollTop).toBe(0);
    expect(screen.getByRole('searchbox', { name: '搜索英雄' })).toHaveValue('阿狸');
    expect(heroButtons(container)).toHaveLength(1);
    expect(heroButtons(container)[0]).toHaveClass('is-selected');
    expect(heroButtons(container)[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('已选 1 个')).toBeInTheDocument();
    expect(container.querySelector('.rec-match-card')).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('.rec-match-extra')).not.toBeNull();

    // 切到同一 tab 不再改变滚动位置
    scroll.scrollTop = 33;
    fireEvent.click(screen.getByRole('tab', { name: '阵容匹配' }));
    expect(scroll.scrollTop).toBe(33);
  });
});

describe('页面状态合成与刷新注册', () => {
  it('按当前 tab 合成 loading / error / cache / meta（旧 updateStatus 优先级）', async () => {
    const itemsPending = deferred<ReturnType<typeof makeItemsResponse>>();
    const compsPending = deferred<ReturnType<typeof makeCompsResponse>>();
    itemsGuideMock.mockReturnValueOnce(itemsPending.promise);
    compsMock.mockReturnValueOnce(compsPending.promise);
    const { shellBox } = renderRecommendPage();
    await flush();
    expect(shellBox.current?.status).toMatchObject({
      loading: true,
      error: null,
      cache: null,
      meta: null,
      local: false,
    });

    await act(async () => {
      itemsPending.resolve(makeItemsResponse(ITEMS));
      compsPending.resolve(makeCompsResponse(COMPS));
      await Promise.all([itemsPending.promise, compsPending.promise]);
    });
    expect(shellBox.current?.status.loading).toBe(false);
    expect(shellBox.current?.status.cache).toEqual(CACHE_LIVE);
    expect(shellBox.current?.status.meta).toMatchObject({
      patch: COMPS_META.patch,
      artifactVersion: COMPS_META.artifactVersion,
      region: 'global',
    });

    // match：英雄列表加载中 → loading；完成后恢复
    const champsPending = deferred<ReturnType<typeof makeChampionsResponse>>();
    championsMock.mockReturnValueOnce(champsPending.promise);
    fireEvent.click(screen.getByRole('tab', { name: '阵容匹配' }));
    await flush();
    expect(shellBox.current?.status.loading).toBe(true);
    await act(async () => {
      champsPending.resolve(makeChampionsResponse([AHRI, GAREN]));
      await champsPending.promise;
    });
    expect(shellBox.current?.status.loading).toBe(false);
    expect(shellBox.current?.status.error).toBeNull();
  });

  it('全局刷新按当前 tab 刷新所需数据：craft=items+comps；match=champs+comps', async () => {
    const { shellBox } = renderRecommendPage();
    await flush();
    expect([itemsGuideMock.mock.calls.length, compsMock.mock.calls.length, championsMock.mock.calls.length]).toEqual([
      1, 1, 0,
    ]);

    // craft：只刷 items + comps
    await act(async () => {
      await shellBox.current?.refreshCurrent();
    });
    await flush();
    expect([itemsGuideMock.mock.calls.length, compsMock.mock.calls.length, championsMock.mock.calls.length]).toEqual([
      2, 2, 0,
    ]);

    // match：刷 champions + comps（不刷 items）
    fireEvent.click(screen.getByRole('tab', { name: '阵容匹配' }));
    await flush();
    expect(championsMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      await shellBox.current?.refreshCurrent();
    });
    await flush();
    expect([itemsGuideMock.mock.calls.length, compsMock.mock.calls.length, championsMock.mock.calls.length]).toEqual([
      2, 3, 2,
    ]);
  });
});
