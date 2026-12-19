import { act, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../toast/ToastProvider';
import { useOpggQuery } from './useOpggQuery';

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

/** 模拟 Tauri 运行时：只有该运行时才启用磁盘优先与后台刷新。 */
function setTauriRuntime(): void {
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
}

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  vi.useRealTimers();
});

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeCache<T>(initial: T | null) {
  let value = initial;
  return {
    get: vi.fn((): T | null => value),
    set: vi.fn((next: T): void => {
      value = next;
    }),
  };
}

describe('useOpggQuery', () => {
  it('缓存命中：立即使用缓存数据，不置 loading、不发请求', () => {
    const cache = makeCache<string>('cached');
    const fetcher = vi.fn(() => Promise.resolve('fresh'));
    const { result } = renderHook(
      () =>
        useOpggQuery<string>({
          cacheKey: 'k1',
          cache,
          fetcher,
          errorToast: { prefix: '失败：' },
        }),
      { wrapper },
    );
    expect(result.current.data).toBe('cached');
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('缓存未命中：loading=true 并请求，成功后写 data / 写回缓存', async () => {
    const pending = deferred<string>();
    const cache = makeCache<string>(null);
    const fetcher = vi.fn(() => pending.promise);
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeNull();

    await act(async () => {
      pending.resolve('loaded');
      await pending.promise;
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBe('loaded');
    expect(result.current.error).toBeNull();
    expect(cache.set).toHaveBeenCalledWith('loaded');
  });

  it('自动请求失败：清空 data、error=message，并按 errorToast 弹 toast', async () => {
    const cache = makeCache<string>(null);
    const fetcher = vi.fn(() => Promise.reject(new Error('网络炸了')));
    const { result } = renderHook(
      () =>
        useOpggQuery<string>({
          cacheKey: 'k1',
          cache,
          fetcher,
          errorToast: { prefix: '加载数据失败：', duration: 3000 },
        }),
      { wrapper },
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe('网络炸了');
    expect(cache.set).not.toHaveBeenCalled();
    expect(screen.getByText('加载数据失败：网络炸了')).toBeInTheDocument();
  });

  it('未配置 errorToast 时失败不弹 toast', async () => {
    const cache = makeCache<string>(null);
    const fetcher = vi.fn(() => Promise.reject('后端报错'));
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher, errorToast: null }),
      { wrapper },
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.error).toBe('后端报错');
    expect(screen.queryByText(/后端报错/)).toBeNull();
  });

  it('refresh 强制绕过缓存并写回；失败时清空 data、置 error、reject 且不弹 query 级 toast', async () => {
    const cache = makeCache<string>('cached');
    const fetcher = vi.fn().mockResolvedValueOnce('fresh');
    const { result } = renderHook(
      () =>
        useOpggQuery<string>({
          cacheKey: 'k1',
          cache,
          fetcher,
          errorToast: { prefix: '加载失败：' },
        }),
      { wrapper },
    );
    expect(result.current.data).toBe('cached');
    await act(async () => {
      await result.current.refresh();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe('fresh');
    expect(cache.set).toHaveBeenCalledWith('fresh');

    fetcher.mockRejectedValueOnce(new Error('刷新炸了'));
    await act(async () => {
      await expect(result.current.refresh()).rejects.toThrow('刷新炸了');
    });
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe('刷新炸了');
    expect(result.current.loading).toBe(false);
    expect(screen.queryByText(/刷新炸了/)).toBeNull();
  });

  it('key 变化 / 卸载后丢弃过期响应', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const cache = { get: vi.fn((): string | null => null), set: vi.fn() };
    const fetcher = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const emptyKey: string | null = null;
    const { result, rerender, unmount } = renderHook<
      ReturnType<typeof useOpggQuery<string>>,
      { key: string | null }
    >(({ key }) => useOpggQuery<string>({ cacheKey: key, cache, fetcher }), {
      wrapper,
      initialProps: { key: emptyKey },
    });
    expect(fetcher).toHaveBeenCalledTimes(0);
    rerender({ key: 'a' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    rerender({ key: 'b' });
    expect(fetcher).toHaveBeenCalledTimes(2);

    await act(async () => {
      second.resolve('B');
      await second.promise;
    });
    expect(result.current.data).toBe('B');

    await act(async () => {
      first.resolve('A');
      await first.promise;
    });
    expect(result.current.data).toBe('B');
    expect(cache.set).toHaveBeenCalledTimes(1);
    expect(cache.set).toHaveBeenCalledWith('B');

    const third = deferred<string>();
    fetcher.mockReturnValueOnce(third.promise);
    rerender({ key: 'c' });
    expect(result.current.loading).toBe(true);
    unmount();
    await act(async () => {
      third.resolve('C');
      await third.promise;
    });
    expect(cache.set).toHaveBeenCalledTimes(1);
  });

  it('cacheKey=null 停用：不请求；refresh 直接 resolve', async () => {
    const fetcher = vi.fn(() => Promise.resolve('x'));
    const cache = makeCache<string>('unused');
    const { result } = renderHook(
      () =>
        useOpggQuery<string>({ cacheKey: null, cache, fetcher, initial: 'init' }),
      { wrapper },
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBe('init');
    await act(async () => {
      await result.current.refresh();
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('ensure：仅在无 data 且未 loading / 未 error 时发起请求；有 data 或 error 时不请求', async () => {
    const cache = makeCache<string | null>(null);
    const fetcher = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('later')
      .mockRejectedValueOnce(new Error('错误态'));
    const { result } = renderHook(
      () =>
        useOpggQuery<string | null>({ cacheKey: 'k', cache, fetcher }),
      { wrapper },
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();

    act(() => {
      result.current.ensure();
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.data).toBe('later');

    act(() => {
      result.current.ensure();
    });
    expect(fetcher).toHaveBeenCalledTimes(2);

    await act(async () => {
      await expect(result.current.refresh()).rejects.toThrow('错误态');
    });
    expect(result.current.error).toBe('错误态');
    act(() => {
      result.current.ensure();
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('Tauri 运行时内存缓存命中：先展示缓存，后台刷新成功后切换为云端数据', async () => {
    setTauriRuntime();
    const pending = deferred<string>();
    const cache = makeCache<string>('old');
    const fetcher = vi.fn(() => pending.promise);
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    expect(result.current.data).toBe('old');
    expect(result.current.loading).toBe(false);
    expect(result.current.revalidating).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve('fresh');
      await pending.promise;
    });
    expect(result.current.data).toBe('fresh');
    expect(result.current.revalidating).toBe(false);
    expect(cache.set).toHaveBeenCalledWith('fresh');
  });

  it('磁盘缓存命中：先立即展示磁盘数据，云端就位后切换；未命中则前台加载', async () => {
    setTauriRuntime();
    const disk = deferred<string | null>();
    const cloud = deferred<string>();
    const cache = {
      get: vi.fn((): string | null => null),
      set: vi.fn(),
      load: vi.fn(() => disk.promise),
    };
    const fetcher = vi.fn(() => cloud.promise);
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    expect(cache.load).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();

    await act(async () => {
      disk.resolve('from-disk');
      await disk.promise;
    });
    expect(result.current.data).toBe('from-disk');
    expect(result.current.loading).toBe(false);
    expect(result.current.revalidating).toBe(true);
    expect(cache.set).toHaveBeenCalledWith('from-disk');
    expect(fetcher).toHaveBeenCalledTimes(1);

    await act(async () => {
      cloud.resolve('from-cloud');
      await cloud.promise;
    });
    expect(result.current.data).toBe('from-cloud');

    // 磁盘未命中：保持 loading 直到云端返回
    const missDisk = vi.fn(() => Promise.resolve(null));
    const cloud2 = deferred<string>();
    const { result: second } = renderHook(
      () =>
        useOpggQuery<string>({
          cacheKey: 'k2',
          cache: { get: () => null, set: vi.fn(), load: missDisk },
          fetcher: () => cloud2.promise,
        }),
      { wrapper },
    );
    await flush();
    expect(second.current.loading).toBe(true);
    await act(async () => {
      cloud2.resolve('later');
      await cloud2.promise;
    });
    expect(second.current.data).toBe('later');
    expect(second.current.loading).toBe(false);
  });

  it('10 秒超时：保留旧数据、结束 loading/revalidating、不报错；晚到响应仍切换', async () => {
    vi.useFakeTimers();
    setTauriRuntime();
    const pending = deferred<string>();
    const cache = makeCache<string>('old');
    const fetcher = vi.fn(() => pending.promise);
    const { result } = renderHook(
      () => useOpggQuery<string>({ cacheKey: 'k1', cache, fetcher }),
      { wrapper },
    );
    expect(result.current.revalidating).toBe(true);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current.revalidating).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBe('old');
    expect(result.current.error).toBeNull();

    await act(async () => {
      pending.resolve('late');
      await pending.promise;
    });
    expect(result.current.data).toBe('late');
    expect(result.current.error).toBeNull();
  });

  it('无数据时 10 秒超时：结束 loading、不报错；晚到成功仍展示；晚到失败静默', async () => {
    vi.useFakeTimers();
    const slow = deferred<string>();
    const fetcher = vi.fn(() => slow.promise);
    const { result } = renderHook(
      () =>
        useOpggQuery<string>({
          cacheKey: 'k1',
          fetcher,
          errorToast: { prefix: '加载失败：' },
        }),
      { wrapper },
    );
    expect(result.current.loading).toBe(true);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();

    await act(async () => {
      slow.reject(new Error('慢失败'));
      await slow.promise.catch(() => undefined);
    });
    expect(result.current.error).toBeNull();
    expect(screen.queryByText(/慢失败/)).toBeNull();

    // 超时后再发起的新请求，成功后正常展示
    const ok = deferred<string>();
    fetcher.mockReturnValueOnce(ok.promise);
    act(() => {
      result.current.ensure();
    });
    await act(async () => {
      ok.resolve('finally');
      await ok.promise;
    });
    expect(result.current.data).toBe('finally');
    expect(result.current.error).toBeNull();
  });

  it('后台刷新失败：保留旧数据、不置错误、不弹 toast', async () => {
    setTauriRuntime();
    const cache = makeCache<string>('old');
    const fetcher = vi.fn(() => Promise.reject(new Error('后台失败')));
    const { result } = renderHook(
      () =>
        useOpggQuery<string>({
          cacheKey: 'k1',
          cache,
          fetcher,
          errorToast: { prefix: '加载失败：' },
        }),
      { wrapper },
    );
    await flush();
    expect(result.current.data).toBe('old');
    expect(result.current.error).toBeNull();
    expect(result.current.revalidating).toBe(false);
    expect(screen.queryByText(/后台失败/)).toBeNull();
  });

  it('key 变化后丢弃过期的磁盘读取结果', async () => {
    setTauriRuntime();
    const firstDisk = deferred<string | null>();
    const cache = {
      get: vi.fn((): string | null => null),
      set: vi.fn(),
      load: vi
        .fn<() => Promise<string | null>>()
        .mockReturnValueOnce(firstDisk.promise)
        .mockResolvedValueOnce(null),
    };
    const fetcher = vi.fn().mockResolvedValue('B');
    const { result, rerender } = renderHook<
      ReturnType<typeof useOpggQuery<string>>,
      { key: string }
    >(({ key }) => useOpggQuery<string>({ cacheKey: key, cache, fetcher }), {
      wrapper,
      initialProps: { key: 'a' },
    });
    rerender({ key: 'b' });
    await flush();
    expect(result.current.data).toBe('B');

    await act(async () => {
      firstDisk.resolve('A');
      await firstDisk.promise;
    });
    expect(result.current.data).toBe('B');
    expect(cache.set).not.toHaveBeenCalledWith('A');
  });
});
