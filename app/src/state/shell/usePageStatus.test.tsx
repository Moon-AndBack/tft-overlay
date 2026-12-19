import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CacheInfo } from '../../types';
import { ToastProvider } from '../toast/ToastProvider';
import { ShellProvider, useShell } from './ShellProvider';
import { usePageStatus, useRegisterRefresh } from './usePageStatus';

function wrapper({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ShellProvider>{children}</ShellProvider>
    </ToastProvider>
  );
}

const CACHE: CacheInfo = { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' };

describe('usePageStatus', () => {
  it('把页面状态上报到 ShellProvider，并通过浅比较避免重复更新', async () => {
    let renders = 0;
    const noError: string | null = null;
    const { result, rerender } = renderHook<
      ReturnType<typeof useShell>,
      { loading: boolean; error: string | null }
    >(
      ({ loading, error }) => {
        renders += 1;
        const shell = useShell();
        usePageStatus({
          loading,
          error,
          cache: loading || error ? null : CACHE,
          meta: loading || error ? null : { patch: '15.1' },
          local: false,
          label: '',
        });
        return shell;
      },
      { wrapper, initialProps: { loading: true, error: noError } },
    );
    expect(result.current.status.loading).toBe(true);
    expect(result.current.status.error).toBeNull();
    const afterInitial = renders;
    expect(afterInitial).toBeLessThan(5);
    await act(async () => {
      await Promise.resolve();
    });
    expect(renders).toBe(afterInitial);

    rerender({ loading: true, error: noError });
    expect(result.current.status.loading).toBe(true);

    rerender({ loading: false, error: noError });
    expect(result.current.status.loading).toBe(false);
    expect(result.current.status.cache).toBe(CACHE);
    expect(result.current.status.meta).toEqual({ patch: '15.1' });
    const afterLive = renders;
    await act(async () => {
      await Promise.resolve();
    });
    expect(renders).toBe(afterLive);

    rerender({ loading: false, error: '读取失败' });
    expect(result.current.status.error).toBe('读取失败');
    expect(result.current.status.cache).toBeNull();
    expect(result.current.status.meta).toBeNull();
  });

  it('支持自定义本地状态字段', () => {
    const { result } = renderHook(
      () => {
        usePageStatus({ loading: false, error: null, local: true, label: '本地收藏' });
        return useShell();
      },
      { wrapper },
    );
    expect(result.current.status).toEqual({
      loading: false,
      error: null,
      cache: null,
      meta: null,
      local: true,
      label: '本地收藏',
    });
  });
});

describe('useRegisterRefresh', () => {
  it('挂载注册、更新引用不改注册函数、卸载清空 handler', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender, unmount } = renderHook(
      ({ handler }: { handler: () => void }) => {
        useRegisterRefresh(handler);
        return useShell();
      },
      { wrapper, initialProps: { handler: first } },
    );

    await act(async () => {
      await result.current.refreshCurrent();
    });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();

    rerender({ handler: second });
    await act(async () => {
      await result.current.refreshCurrent();
    });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    unmount();
    const fresh = renderHook(() => useShell(), { wrapper });
    act(() => {
      fresh.result.current.navigate('items');
    });
    expect(fresh.result.current.activePage).toBe('items');
  });

  it('handler 为 null 时清空已注册 handler，refreshCurrent 改为重挂载', async () => {
    const handler = vi.fn();
    const { result, rerender } = renderHook(
      ({ active }: { active: boolean }) => {
        useRegisterRefresh(active ? handler : null);
        return useShell();
      },
      { wrapper, initialProps: { active: true } },
    );
    rerender({ active: false });
    const before = result.current.mountKey;
    await act(async () => {
      await result.current.refreshCurrent();
    });
    expect(handler).not.toHaveBeenCalled();
    expect(result.current.mountKey).toBe(before + 1);
  });
});
