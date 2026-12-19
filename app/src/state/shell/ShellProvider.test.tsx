import { act, cleanup, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CacheInfo } from '../../types';
import { ToastProvider } from '../toast/ToastProvider';
import { ShellProvider, useShell } from './ShellProvider';

function wrapper({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ShellProvider>{children}</ShellProvider>
    </ToastProvider>
  );
}

const CACHE: CacheInfo = { fromCache: true, cachedAt: '2026-12-17T08:00:00.000Z' };

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('ShellProvider', () => {
  it('初始状态：comps 页、空参数、mountKey=0、status 空闲、refreshBusy=false', () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    expect(result.current.activePage).toBe('comps');
    expect(result.current.params).toEqual({});
    expect(result.current.mountKey).toBe(0);
    expect(result.current.status).toEqual({
      loading: false,
      error: null,
      cache: null,
      meta: null,
      local: false,
      label: '',
    });
    expect(result.current.refreshBusy).toBe(false);
  });

  it('navigate 合法页面：切换页面/参数、mountKey+1、重置状态并清空刷新 handler', async () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    const handler = vi.fn();
    act(() => {
      result.current.setStatus({ loading: true, error: '旧错误', local: true, label: '旧标签' });
      result.current.registerRefresh(handler);
    });
    expect(result.current.status.loading).toBe(true);

    let ok = false;
    const params = { recommend: { tab: 'match' as const } };
    act(() => {
      ok = result.current.navigate('champions', params);
    });
    expect(ok).toBe(true);
    expect(result.current.activePage).toBe('champions');
    expect(result.current.params).toEqual({ recommend: { tab: 'match' } });
    expect(result.current.params).not.toBe(params);
    expect(result.current.mountKey).toBe(1);
    expect(result.current.status).toEqual({
      loading: false,
      error: null,
      cache: null,
      meta: null,
      local: false,
      label: '',
    });

    let refreshed: Promise<void> = Promise.resolve();
    act(() => {
      refreshed = result.current.refreshCurrent();
    });
    await act(async () => {
      await refreshed;
    });
    expect(handler).not.toHaveBeenCalled();
    expect(result.current.mountKey).toBe(2);
  });

  it('navigate 无效页面：toast「页面不存在：…」且状态不变', () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    let ok = true;
    act(() => {
      ok = result.current.navigate('unknown');
    });
    expect(ok).toBe(false);
    expect(result.current.activePage).toBe('comps');
    expect(result.current.mountKey).toBe(0);
    expect(screen.getByText('页面不存在：unknown')).toHaveClass('toast-error');
  });

  it('setStatus 只合并传入字段并规范化（未传字段保持原值）', () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    act(() => {
      result.current.setStatus({ loading: true });
    });
    expect(result.current.status).toEqual({
      loading: true,
      error: null,
      cache: null,
      meta: null,
      local: false,
      label: '',
    });

    act(() => {
      result.current.setStatus({
        cache: CACHE,
        meta: { patch: '15.1', version: '15.1' },
        label: '本地收藏',
        local: true,
      });
    });
    expect(result.current.status.loading).toBe(true);
    expect(result.current.status.cache).toBe(CACHE);
    expect(result.current.status.meta).toEqual({ patch: '15.1', version: '15.1' });
    expect(result.current.status.local).toBe(true);
    expect(result.current.status.label).toBe('本地收藏');

    act(() => {
      result.current.setStatus({
        loading: false,
        error: '读取失败',
        cache: null,
        local: false,
        label: '',
      });
    });
    expect(result.current.status).toEqual({
      loading: false,
      error: '读取失败',
      cache: null,
      meta: { patch: '15.1', version: '15.1' },
      local: false,
      label: '',
    });

    act(() => {
      result.current.setStatus({ error: '', meta: null });
    });
    expect(result.current.status.error).toBeNull();
    expect(result.current.status.meta).toBeNull();
  });

  it('dataState：loading > error > success（缓存回退/本地不算错误） > idle', () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    expect(result.current.dataState).toBe('idle');

    // 拉取中（即使带旧缓存也优先 loading）
    act(() => {
      result.current.setStatus({ loading: true, cache: CACHE });
    });
    expect(result.current.dataState).toBe('loading');

    // 失败
    act(() => {
      result.current.setStatus({ loading: false, error: '炸了', cache: null });
    });
    expect(result.current.dataState).toBe('error');

    // 缓存回退不算错误：fromCache 数据 + 无错误 → success
    act(() => {
      result.current.setStatus({ loading: false, error: null, cache: CACHE });
    });
    expect(result.current.dataState).toBe('success');

    // 本地数据 → success
    act(() => {
      result.current.setStatus({ cache: null, local: true, label: '本地收藏' });
    });
    expect(result.current.dataState).toBe('success');

    // 清空后回到 idle
    act(() => {
      result.current.setStatus({ local: false, label: '' });
    });
    expect(result.current.dataState).toBe('idle');
  });

  it('refreshCurrent 有 handler：busy 期间防重入，完成后恢复', async () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    const gate = deferred();
    const handler = vi.fn(() => gate.promise);
    act(() => {
      result.current.registerRefresh(handler);
    });

    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = result.current.refreshCurrent();
    });
    expect(result.current.refreshBusy).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.refreshCurrent();
    });
    expect(handler).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
      await running;
    });
    expect(result.current.refreshBusy).toBe(false);
  });

  it('refreshCurrent 失败：toast「刷新失败：…」、置 error 状态并恢复 busy，Promise 不 reject', async () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    act(() => {
      result.current.registerRefresh(async () => {
        throw new Error('网络炸了');
      });
    });
    await act(async () => {
      await expect(result.current.refreshCurrent()).resolves.toBeUndefined();
    });
    expect(screen.getByText('刷新失败：网络炸了')).toHaveClass('toast-error');
    expect(result.current.status).toEqual({
      loading: false,
      error: '网络炸了',
      cache: null,
      meta: null,
      local: false,
      label: '',
    });
    expect(result.current.refreshBusy).toBe(false);
    expect(result.current.mountKey).toBe(0);
  });

  it('刷新失败前已导航离开：不覆盖新页面状态；registerRefresh(null) 清空 handler', async () => {
    const { result } = renderHook(() => useShell(), { wrapper });
    const gate = deferred();
    act(() => {
      result.current.registerRefresh(() => gate.promise);
    });
    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = result.current.refreshCurrent();
    });
    act(() => {
      result.current.navigate('items');
    });
    expect(result.current.activePage).toBe('items');
    expect(result.current.refreshBusy).toBe(true);

    await act(async () => {
      gate.reject(new Error('慢请求失败'));
      await running;
    });
    expect(result.current.status.error).toBeNull();
    expect(result.current.refreshBusy).toBe(false);
    expect(screen.getByText('刷新失败：慢请求失败')).toBeInTheDocument();
    cleanup();

    const second = renderHook(() => useShell(), { wrapper });
    const handler = vi.fn();
    act(() => {
      second.result.current.registerRefresh(handler);
      second.result.current.registerRefresh(null);
    });
    let promise: Promise<void> = Promise.resolve();
    act(() => {
      promise = second.result.current.refreshCurrent();
    });
    await act(async () => {
      await promise;
    });
    expect(handler).not.toHaveBeenCalled();
    expect(second.result.current.mountKey).toBe(1);
  });
});
