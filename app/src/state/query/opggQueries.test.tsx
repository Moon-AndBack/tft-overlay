import { act, cleanup, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AugmentsResponse,
  ChampionDetailResponse,
  ChampionsResponse,
  CompDetailResponse,
  CompFilters,
  CompsResponse,
  ItemsGuideResponse,
  ItemStatsResponse,
} from '../../types';
import * as api from '../../api';
import { dataCache } from '../../lib/dataCache';
import { ToastProvider } from '../toast/ToastProvider';
import {
  useAugmentsQuery,
  useChampionDetailQuery,
  useChampionsQuery,
  useCompDetailQuery,
  useCompsQuery,
  useFitCompsQuery,
  useItemStatsQuery,
  useItemsGuideQuery,
} from './opggQueries';

vi.mock('../../api', () => ({
  comps: vi.fn(),
  compDetail: vi.fn(),
  champions: vi.fn(),
  championDetail: vi.fn(),
  augments: vi.fn(),
  itemsGuide: vi.fn(),
  itemStats: vi.fn(),
  readCache: vi.fn(),
}));

const compsMock = vi.mocked(api.comps);
const compDetailMock = vi.mocked(api.compDetail);
const championsMock = vi.mocked(api.champions);
const championDetailMock = vi.mocked(api.championDetail);
const augmentsMock = vi.mocked(api.augments);
const itemsGuideMock = vi.mocked(api.itemsGuide);
const itemStatsMock = vi.mocked(api.itemStats);
const readCacheMock = vi.mocked(api.readCache);

const FILTERS: CompFilters = { region: 'kr', tier: 'MASTER', window: '48' };
const CACHE = { fromCache: false, cachedAt: null };

function json<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value));
}

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  dataCache.clearCache();
});

describe('opggQueries 包装', () => {
  it('useCompsQuery：按筛选参数请求并写回 comps 缓存，再次挂载命中缓存', async () => {
    const resp = json<CompsResponse>({ comps: [{ id: 'a' }], meta: {}, cache: CACHE });
    compsMock.mockResolvedValue(resp);
    const first = renderHook(() => useCompsQuery(FILTERS), { wrapper });
    expect(compsMock).toHaveBeenCalledWith({
      region: 'kr',
      tier: 'MASTER',
      window: '48',
    });
    await flush();
    expect(first.result.current.data).toBe(resp);
    expect(dataCache.getComps(FILTERS)?.response).toBe(resp);
    first.unmount();

    compsMock.mockClear();
    const second = renderHook(() => useCompsQuery(FILTERS), { wrapper });
    expect(compsMock).not.toHaveBeenCalled();
    expect(second.result.current.data).toBe(resp);
    expect(second.result.current.loading).toBe(false);
    second.unmount();

    const resp2 = json<CompsResponse>({ comps: [], meta: {}, cache: CACHE });
    compsMock.mockResolvedValue(resp2);
    const third = renderHook(({ f }: { f: CompFilters }) => useCompsQuery(f), {
      wrapper,
      initialProps: { f: { ...FILTERS, region: 'na' } },
    });
    expect(compsMock).toHaveBeenCalledWith({ region: 'na', tier: 'MASTER', window: '48' });
    await flush();
    expect(third.result.current.data).toBe(resp2);
  });

  it('useCompsQuery：历史补丁 version/runId 透传，且与最新补丁缓存隔离', async () => {
    const latest = json<CompsResponse>({ comps: [], meta: {}, cache: CACHE });
    const patched = json<CompsResponse>({ comps: [{ id: 'p' }], meta: {}, cache: CACHE });
    compsMock.mockResolvedValueOnce(latest).mockResolvedValueOnce(patched);
    const latestHook = renderHook(() => useCompsQuery(FILTERS), { wrapper });
    await flush();
    expect(dataCache.getComps(FILTERS)?.response).toBe(latest);
    latestHook.unmount();

    const PATCH_FILTERS: CompFilters = { ...FILTERS, version: '19.2', runId: 'run-1' };
    const patchHook = renderHook(() => useCompsQuery(PATCH_FILTERS), { wrapper });
    expect(compsMock).toHaveBeenLastCalledWith({
      region: 'kr',
      tier: 'MASTER',
      window: '48',
      version: '19.2',
      runId: 'run-1',
    });
    await flush();
    expect(patchHook.result.current.data).toBe(patched);
    expect(dataCache.getComps(PATCH_FILTERS)?.response).toBe(patched);
    patchHook.unmount();

    compsMock.mockClear();
    const again = renderHook(() => useCompsQuery(PATCH_FILTERS), { wrapper });
    expect(compsMock).not.toHaveBeenCalled();
    expect(again.result.current.data).toBe(patched);
  });

  it('useCompsQuery 失败按前缀 toast；useCompDetailQuery 支持 null 停用与必填 deckId', async () => {
    compsMock.mockRejectedValueOnce('炸了');
    const compsHook = renderHook(() => useCompsQuery(FILTERS), { wrapper });
    await flush();
    expect(compsHook.result.current.error).toBe('炸了');
    expect(screen.getByText('加载阵容失败：炸了')).toBeInTheDocument();
    cleanup();

    const detailResp = json<CompDetailResponse>({ comp: { id: 'd1' }, cache: CACHE, meta: {} });
    compDetailMock.mockResolvedValue(detailResp);
    const emptyDeck: string | null = null;
    const detailHook = renderHook<ReturnType<typeof useCompDetailQuery>, { deckId: string | null }>(
      ({ deckId }) => useCompDetailQuery(deckId, FILTERS),
      { wrapper, initialProps: { deckId: emptyDeck } },
    );
    expect(compDetailMock).not.toHaveBeenCalled();
    expect(detailHook.result.current.loading).toBe(false);

    detailHook.rerender({ deckId: 'd1' });
    expect(compDetailMock).toHaveBeenCalledWith('d1', {
      region: 'kr',
      tier: 'MASTER',
      window: '48',
    });
    await flush();
    expect(detailHook.result.current.data).toBe(detailResp);
    expect(dataCache.getCompDetail(FILTERS, 'd1')?.response).toBe(detailResp);

    compDetailMock.mockRejectedValueOnce(new Error('详情失败'));
    detailHook.rerender({ deckId: 'd2' });
    await flush();
    expect(detailHook.result.current.error).toBe('详情失败');
    expect(screen.getByText('加载阵容详情失败：详情失败')).toBeInTheDocument();
  });

  it('useChampionsQuery / useChampionDetailQuery 使用正确缓存键与参数', async () => {
    const champsResp = json<ChampionsResponse>({ champions: [], meta: {}, cache: CACHE });
    championsMock.mockResolvedValue(champsResp);
    const champsHook = renderHook(() => useChampionsQuery('kr'), { wrapper });
    expect(championsMock).toHaveBeenCalledWith({ region: 'kr' });
    await flush();
    expect(champsHook.result.current.data).toBe(champsResp);
    expect(dataCache.getChampions('kr')?.response).toBe(champsResp);
    champsHook.unmount();

    championsMock.mockClear();
    const defaultHook = renderHook(() => useChampionsQuery(), { wrapper });
    expect(championsMock).toHaveBeenCalledWith({ region: 'global' });
    await flush();
    expect(defaultHook.result.current.data).toBe(champsResp);
    expect(dataCache.getChampions('global')?.response).toBe(champsResp);

    const detailResp = json<ChampionDetailResponse>({
      champion: { key: 'DA_Ahri' },
      meta: {},
      cache: CACHE,
    });
    championDetailMock.mockResolvedValue(detailResp);
    const emptyKey: string | null = null;
    const detailHook = renderHook<
      ReturnType<typeof useChampionDetailQuery>,
      { key: string | null }
    >(({ key }) => useChampionDetailQuery(key, 'kr', 'MASTER'), {
      wrapper,
      initialProps: { key: emptyKey },
    });
    expect(championDetailMock).not.toHaveBeenCalled();
    detailHook.rerender({ key: 'DA_Ahri' });
    expect(championDetailMock).toHaveBeenCalledWith('DA_Ahri', {
      region: 'kr',
      tier: 'MASTER',
    });
    await flush();
    expect(detailHook.result.current.data).toBe(detailResp);
    expect(dataCache.getChampionDetail('kr', 'MASTER', 'DA_Ahri')?.response).toBe(detailResp);

    championDetailMock.mockRejectedValueOnce(new Error('英雄失败'));
    detailHook.rerender({ key: 'DA_Jhin' });
    await flush();
    expect(screen.getByText('加载英雄详情失败：英雄失败')).toBeInTheDocument();
  });

  it('useChampionsQuery silent 模式失败不弹 toast，默认模式失败仍 toast', async () => {
    championsMock.mockRejectedValueOnce(new Error('静默失败'));
    const silentHook = renderHook(() => useChampionsQuery('kr', { silent: true }), { wrapper });
    expect(championsMock).toHaveBeenCalledWith({ region: 'kr' });
    await flush();
    expect(silentHook.result.current.error).toBe('静默失败');
    expect(silentHook.result.current.data).toBeNull();
    expect(screen.queryByText(/静默失败/)).toBeNull();
    silentHook.unmount();

    championsMock.mockRejectedValueOnce(new Error('后台炸了'));
    const loudHook = renderHook(() => useChampionsQuery('kr'), { wrapper });
    await flush();
    expect(loudHook.result.current.error).toBe('后台炸了');
    expect(screen.getByText('加载英雄失败：后台炸了')).toBeInTheDocument();

    const champsResp = json<ChampionsResponse>({ champions: [], meta: {}, cache: CACHE });
    championsMock.mockResolvedValueOnce(champsResp);
    loudHook.unmount();
    const okHook = renderHook(() => useChampionsQuery('na', { silent: true }), { wrapper });
    await flush();
    expect(okHook.result.current.data).toBe(champsResp);
    expect(dataCache.getChampions('na')?.response).toBe(champsResp);
  });

  it('useAugmentsQuery / useItemsGuideQuery 无参数请求并复用各自单例缓存', async () => {
    const augResp = json<AugmentsResponse>({ augments: [], meta: {}, cache: CACHE });
    augmentsMock.mockResolvedValue(augResp);
    const augHook = renderHook(() => useAugmentsQuery(), { wrapper });
    expect(augmentsMock).toHaveBeenCalledWith();
    await flush();
    expect(augHook.result.current.data).toBe(augResp);
    expect(dataCache.getAugments()?.response).toBe(augResp);
    augHook.unmount();
    augmentsMock.mockClear();
    const augAgain = renderHook(() => useAugmentsQuery(), { wrapper });
    expect(augmentsMock).not.toHaveBeenCalled();
    expect(augAgain.result.current.data).toBe(augResp);
    augAgain.unmount();

    augmentsMock.mockRejectedValueOnce(new Error('符文失败'));
    dataCache.clearCache();
    renderHook(() => useAugmentsQuery(), { wrapper });
    await flush();
    expect(screen.getByText('加载强化符文失败：符文失败')).toBeInTheDocument();
    cleanup();

    const guideResp = json<ItemsGuideResponse>({
      items: [],
      components: [],
      meta: {},
      cache: CACHE,
    });
    itemsGuideMock.mockResolvedValue(guideResp);
    const guideHook = renderHook(() => useItemsGuideQuery(), { wrapper });
    expect(itemsGuideMock).toHaveBeenCalledWith();
    await flush();
    expect(guideHook.result.current.data).toBe(guideResp);
    expect(dataCache.getItemsGuide()?.response).toBe(guideResp);

    itemsGuideMock.mockRejectedValueOnce(new Error('图鉴失败'));
    dataCache.clearCache();
    guideHook.unmount();
    renderHook(() => useItemsGuideQuery(), { wrapper });
    await flush();
    expect(screen.getByText('加载装备图鉴失败：图鉴失败')).toBeInTheDocument();
  });

  it('useItemStatsQuery 只传 region/tier 并写回 item-stats 缓存', async () => {
    const statsResp = json<ItemStatsResponse>({ items: [], meta: {}, cache: CACHE });
    itemStatsMock.mockResolvedValue(statsResp);
    const hook = renderHook(() => useItemStatsQuery(FILTERS), { wrapper });
    expect(itemStatsMock).toHaveBeenCalledWith({ region: 'kr', tier: 'MASTER' });
    await flush();
    expect(hook.result.current.data).toBe(statsResp);
    expect(dataCache.getItemStats(FILTERS)?.response).toBe(statsResp);

    itemStatsMock.mockRejectedValueOnce(new Error('排行失败'));
    hook.unmount();
    const failHook = renderHook(() => useItemStatsQuery({ ...FILTERS, region: 'na' }), { wrapper });
    await flush();
    expect(failHook.result.current.error).toBe('排行失败');
    expect(screen.getByText('加载装备排行失败：排行失败')).toBeInTheDocument();
  });

  it('useItemStatsQuery(enabled=false) 停用不请求；enabled 切 true 拉取，再切 false 清空', async () => {
    const statsResp = json<ItemStatsResponse>({ items: [], meta: {}, cache: CACHE });
    itemStatsMock.mockResolvedValue(statsResp);
    const hook = renderHook(
      ({ enabled }: { enabled: boolean }) => useItemStatsQuery(FILTERS, enabled),
      { wrapper, initialProps: { enabled: false } },
    );
    expect(itemStatsMock).not.toHaveBeenCalled();
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.data).toBeNull();
    expect(hook.result.current.error).toBeNull();

    hook.rerender({ enabled: true });
    expect(itemStatsMock).toHaveBeenCalledTimes(1);
    expect(itemStatsMock).toHaveBeenCalledWith({ region: 'kr', tier: 'MASTER' });
    await flush();
    expect(hook.result.current.data).toBe(statsResp);
    expect(dataCache.getItemStats(FILTERS)?.response).toBe(statsResp);

    hook.rerender({ enabled: false });
    expect(hook.result.current.data).toBeNull();
    expect(hook.result.current.loading).toBe(false);

    // 再次启用命中缓存，不重复请求
    hook.rerender({ enabled: true });
    expect(itemStatsMock).toHaveBeenCalledTimes(1);
    expect(hook.result.current.data).toBe(statsResp);
  });

  it('Tauri 运行时磁盘缓存命中：先展示磁盘数据，云端就位后切换', async () => {
    Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
    try {
      const diskResp = json<AugmentsResponse>({
        augments: [],
        meta: {},
        // 明确的过期时间：磁盘命中后仍会后台刷新
        cache: { fromCache: true, cachedAt: '2020-01-01T00:00:00.000Z' },
      });
      const cloudResp = json<AugmentsResponse>({
        augments: [],
        meta: {},
        cache: { fromCache: false, cachedAt: '2026-12-17T09:00:00.000Z' },
      });
      let resolveCloud!: (value: AugmentsResponse) => void;
      const cloud = new Promise<AugmentsResponse>((resolve) => {
        resolveCloud = resolve;
      });
      readCacheMock.mockResolvedValueOnce(diskResp);
      augmentsMock.mockReturnValueOnce(cloud);

      const hook = renderHook(() => useAugmentsQuery(), { wrapper });
      expect(readCacheMock).toHaveBeenCalledWith('augments');
      await flush();
      expect(hook.result.current.data).toBe(diskResp);
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.revalidating).toBe(true);

      await act(async () => {
        resolveCloud(cloudResp);
        await cloud;
      });
      expect(hook.result.current.data).toBe(cloudResp);
      expect(hook.result.current.revalidating).toBe(false);
      expect(dataCache.getAugments()?.response).toBe(cloudResp);
    } finally {
      Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    }
  });

  it('useFitCompsQuery：championKey 为空停用；启用后共享 comps 缓存且失败不 toast', async () => {
    const resp = json<CompsResponse>({ comps: [{ id: 'a' }], meta: {}, cache: CACHE });
    compsMock.mockResolvedValue(resp);
    const emptyFitKey: string | null = null;
    const hook = renderHook<ReturnType<typeof useFitCompsQuery>, { key: string | null }>(
      ({ key }) => useFitCompsQuery(key, FILTERS),
      { wrapper, initialProps: { key: emptyFitKey } },
    );
    expect(compsMock).not.toHaveBeenCalled();
    expect(hook.result.current.loading).toBe(false);

    hook.rerender({ key: 'DA_Ahri' });
    expect(compsMock).toHaveBeenCalledWith({
      region: 'kr',
      tier: 'MASTER',
      window: '48',
    });
    await flush();
    expect(hook.result.current.data).toBe(resp);
    expect(dataCache.getComps(FILTERS)?.response).toBe(resp);

    hook.unmount();
    dataCache.clearCache();
    compsMock.mockRejectedValueOnce(new Error('静默失败'));
    const failHook = renderHook(() => useFitCompsQuery('DA_Jhin', FILTERS), { wrapper });
    await flush();
    expect(failHook.result.current.error).toBe('静默失败');
    expect(screen.queryByText(/静默失败/)).toBeNull();
  });
});
