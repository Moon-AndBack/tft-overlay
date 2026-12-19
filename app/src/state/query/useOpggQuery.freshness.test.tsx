/**
 * useOpggQuery 新鲜期行为：内存条目 fetchedAt / 磁盘 payload cache.cachedAt 在
 * FRESH_CACHE_WINDOW_MS 内时跳过后台刷新，过期或未知时照常刷新。
 */
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../toast/ToastProvider';
import {
  FRESH_CACHE_WINDOW_MS,
  isFreshTimestamp,
  payloadCachedAtMs,
  useOpggQuery,
} from './useOpggQuery';

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

/** 模拟 Tauri 运行时：只有该运行时才启用磁盘优先与后台刷新。 */
function setTauriRuntime(): void {
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
}

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

interface Payload {
  cache: { fromCache: boolean; cachedAt: string | null };
}

describe('useOpggQuery 新鲜期', () => {
  it('内存缓存新鲜期内：展示缓存且不发起后台刷新', async () => {
    setTauriRuntime();
    const cache = {
      get: vi.fn((): string => 'old'),
      set: vi.fn(),
      getFetchedAt: vi.fn(() => Date.now()),
    };
    const fetcher = vi.fn(() => Promise.resolve('fresh'));
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    await flush();
    expect(result.current.data).toBe('old');
    expect(result.current.revalidating).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('内存缓存超过新鲜期：照常后台刷新并切换为云端数据', async () => {
    setTauriRuntime();
    const cache = {
      get: vi.fn((): string => 'old'),
      set: vi.fn(),
      getFetchedAt: vi.fn(() => Date.now() - FRESH_CACHE_WINDOW_MS - 1),
    };
    const fetcher = vi.fn(() => Promise.resolve('fresh'));
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    expect(result.current.revalidating).toBe(true);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe('fresh');
  });

  it('内存缓存缺少 getFetchedAt：视为未知，照常刷新', async () => {
    setTauriRuntime();
    const cache = { get: vi.fn((): string => 'old'), set: vi.fn() };
    const fetcher = vi.fn(() => Promise.resolve('fresh'));
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe('fresh');
  });

  it('磁盘 payload cachedAt 在新鲜期内：展示磁盘数据且不请求云端', async () => {
    setTauriRuntime();
    const disk: Payload = {
      cache: { fromCache: true, cachedAt: new Date(Date.now() - 30_000).toISOString() },
    };
    const cache = {
      get: vi.fn((): Payload | null => null),
      set: vi.fn(),
      load: vi.fn(() => Promise.resolve(disk)),
    };
    const fetcher = vi.fn(() => Promise.resolve(disk));
    const { result } = renderHook(
      () => useOpggQuery<Payload>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    await flush();
    expect(result.current.data).toBe(disk);
    expect(result.current.loading).toBe(false);
    expect(result.current.revalidating).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('磁盘 payload cachedAt 超过新鲜期：展示磁盘数据后仍请求云端', async () => {
    setTauriRuntime();
    const disk: Payload = {
      cache: {
        fromCache: true,
        cachedAt: new Date(Date.now() - FRESH_CACHE_WINDOW_MS - 1).toISOString(),
      },
    };
    const cloud: Payload = { cache: { fromCache: false, cachedAt: null } };
    const cache = {
      get: vi.fn((): Payload | null => null),
      set: vi.fn(),
      load: vi.fn(() => Promise.resolve(disk)),
    };
    const fetcher = vi.fn(() => Promise.resolve(cloud));
    const { result } = renderHook(
      () => useOpggQuery<Payload>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe(cloud);
  });

  it('磁盘 payload cachedAt 非法：视为未知，照常刷新', async () => {
    setTauriRuntime();
    const disk: Payload = { cache: { fromCache: true, cachedAt: 'not-a-date' } };
    const cache = {
      get: vi.fn((): Payload | null => null),
      set: vi.fn(),
      load: vi.fn(() => Promise.resolve(disk)),
    };
    const fetcher = vi.fn(() => Promise.resolve(disk));
    renderHook(() => useOpggQuery<Payload>({ cacheKey: 'k1', cache, fetcher }), { wrapper });
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('新鲜期纯函数', () => {
  const NOW = Date.parse('2026-12-19T08:00:00.000Z');

  it('isFreshTimestamp：窗口内为真，边界/过期/未来/非法为假', () => {
    expect(isFreshTimestamp(NOW, NOW)).toBe(true);
    expect(isFreshTimestamp(NOW - FRESH_CACHE_WINDOW_MS + 1, NOW)).toBe(true);
    expect(isFreshTimestamp(NOW - FRESH_CACHE_WINDOW_MS, NOW)).toBe(false);
    expect(isFreshTimestamp(NOW + 1, NOW)).toBe(false);
    expect(isFreshTimestamp(null, NOW)).toBe(false);
    expect(isFreshTimestamp(Number.NaN, NOW)).toBe(false);
  });

  it('payloadCachedAtMs：解析合法 ISO，缺失/非法返回 null', () => {
    const ISO = '2026-12-19T07:59:30.000Z';
    expect(payloadCachedAtMs({ cache: { cachedAt: ISO } })).toBe(Date.parse(ISO));
    expect(payloadCachedAtMs({ cache: { cachedAt: null } })).toBeNull();
    expect(payloadCachedAtMs({ cache: { cachedAt: 'bad' } })).toBeNull();
    expect(payloadCachedAtMs({ cache: null })).toBeNull();
    expect(payloadCachedAtMs({})).toBeNull();
    expect(payloadCachedAtMs(null)).toBeNull();
    expect(payloadCachedAtMs('text')).toBeNull();
  });
});
