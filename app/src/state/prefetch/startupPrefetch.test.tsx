import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AugmentsResponse,
  ChampionsResponse,
  CompsResponse,
  ItemsGuideResponse,
  ItemStatsResponse,
} from '../../types';
import * as api from '../../api';
import { dataCache } from '../../lib/dataCache';
import { DEFAULT_FILTERS } from '../../lib/filters';
import { ToastProvider } from '../toast/ToastProvider';
import { runStartupPrefetch, STARTUP_PREFETCH_CONCURRENCY, useStartupPrefetch } from './startupPrefetch';

vi.mock('../../api', () => ({
  comps: vi.fn(),
  champions: vi.fn(),
  augments: vi.fn(),
  itemsGuide: vi.fn(),
  itemStats: vi.fn(),
}));

const compsMock = vi.mocked(api.comps);
const championsMock = vi.mocked(api.champions);
const augmentsMock = vi.mocked(api.augments);
const itemsGuideMock = vi.mocked(api.itemsGuide);
const itemStatsMock = vi.mocked(api.itemStats);

const CACHE = { fromCache: false, cachedAt: null };

function json<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value));
}

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function setTauriRuntime(): void {
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
}

const COMPS = json<CompsResponse>({ comps: [], meta: {}, cache: CACHE });
const CHAMPS = json<ChampionsResponse>({ champions: [], meta: {}, cache: CACHE });
const AUGMENTS = json<AugmentsResponse>({ augments: [], meta: {}, cache: CACHE });
const GUIDE = json<ItemsGuideResponse>({ items: [], components: [], meta: {}, cache: CACHE });
const STATS = json<ItemStatsResponse>({ items: [], meta: {}, cache: CACHE });

beforeEach(() => {
  vi.clearAllMocks();
  dataCache.clearCache();
});

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('runStartupPrefetch', () => {
  it('非 Tauri 运行时不发任何请求', async () => {
    await runStartupPrefetch();
    expect(compsMock).not.toHaveBeenCalled();
    expect(championsMock).not.toHaveBeenCalled();
    expect(augmentsMock).not.toHaveBeenCalled();
    expect(itemsGuideMock).not.toHaveBeenCalled();
    expect(itemStatsMock).not.toHaveBeenCalled();
  });

  it('Tauri 运行时按并发上限调用固定命令并回填内存缓存', async () => {
    setTauriRuntime();
    const gate = deferred<void>();
    let active = 0;
    let maxActive = 0;
    const gated = <T,>(value: T) => () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      return gate.promise.then(() => {
        active -= 1;
        return value;
      });
    };
    compsMock.mockImplementation(gated(COMPS));
    championsMock.mockImplementation(gated(CHAMPS));
    augmentsMock.mockImplementation(gated(AUGMENTS));
    itemsGuideMock.mockImplementation(gated(GUIDE));
    itemStatsMock.mockImplementation(gated(STATS));

    const running = runStartupPrefetch();
    await Promise.resolve();
    // 并发受限：gate 未放行前只发起上限个数的命令，其余排队等待
    expect(STARTUP_PREFETCH_CONCURRENCY).toBe(3);
    expect(maxActive).toBe(STARTUP_PREFETCH_CONCURRENCY);
    expect(compsMock).toHaveBeenCalledTimes(1);
    expect(championsMock).toHaveBeenCalledTimes(1);
    expect(augmentsMock).toHaveBeenCalledTimes(1);
    expect(itemsGuideMock).not.toHaveBeenCalled();
    expect(itemStatsMock).not.toHaveBeenCalled();
    expect(compsMock).toHaveBeenCalledWith(DEFAULT_FILTERS);
    expect(championsMock).toHaveBeenCalledWith({ region: DEFAULT_FILTERS.region });

    gate.resolve();
    await act(async () => {
      await running;
    });
    // 前一批结束后剩余命令补位，峰值并发不超过上限
    expect(maxActive).toBe(STARTUP_PREFETCH_CONCURRENCY);
    expect(itemsGuideMock).toHaveBeenCalledTimes(1);
    expect(itemStatsMock).toHaveBeenCalledTimes(1);
    expect(itemStatsMock).toHaveBeenCalledWith({ region: DEFAULT_FILTERS.region, tier: 'ALL' });
    expect(dataCache.getComps(DEFAULT_FILTERS)?.response).toBe(COMPS);
    expect(dataCache.getChampions(DEFAULT_FILTERS.region)?.response).toBe(CHAMPS);
    expect(dataCache.getAugments()?.response).toBe(AUGMENTS);
    expect(dataCache.getItemsGuide()?.response).toBe(GUIDE);
    expect(
      dataCache.getItemStats({ region: DEFAULT_FILTERS.region, tier: 'ALL' })?.response,
    ).toBe(STATS);
  });

  it('单个命令失败被静默吞掉：不 reject、不弹 toast、其它结果照常回填', async () => {
    setTauriRuntime();
    compsMock.mockRejectedValueOnce(new Error('阵容炸了'));
    championsMock.mockResolvedValueOnce(CHAMPS);
    augmentsMock.mockResolvedValueOnce(AUGMENTS);
    itemsGuideMock.mockResolvedValueOnce(GUIDE);
    itemStatsMock.mockResolvedValueOnce(STATS);

    render(
      <ToastProvider>
        <span>probe</span>
      </ToastProvider>,
    );

    await act(async () => {
      await expect(runStartupPrefetch()).resolves.toBeUndefined();
    });
    expect(dataCache.getComps(DEFAULT_FILTERS)).toBeNull();
    expect(dataCache.getChampions(DEFAULT_FILTERS.region)?.response).toBe(CHAMPS);
    expect(dataCache.getAugments()?.response).toBe(AUGMENTS);
    expect(screen.queryByText(/阵容炸了/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('useStartupPrefetch', () => {
  it('挂载后执行一次，重渲染不重复', async () => {
    setTauriRuntime();
    compsMock.mockResolvedValue(COMPS);
    championsMock.mockResolvedValue(CHAMPS);
    augmentsMock.mockResolvedValue(AUGMENTS);
    itemsGuideMock.mockResolvedValue(GUIDE);
    itemStatsMock.mockResolvedValue(STATS);

    const { rerender } = renderHook(() => useStartupPrefetch(), { wrapper });
    await act(async () => {
      await Promise.resolve();
    });
    expect(compsMock).toHaveBeenCalledTimes(1);
    rerender();
    expect(compsMock).toHaveBeenCalledTimes(1);
  });
});
