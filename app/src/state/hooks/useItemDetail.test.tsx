import { act, cleanup, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemDetailResponse } from '../../types';
import { itemDetail } from '../../api';
import { ToastProvider } from '../toast/ToastProvider';
import { useItemDetail, useItemDetailMap } from './useItemDetail';

vi.mock('../../api', () => ({ itemDetail: vi.fn() }));

const itemDetailMock = vi.mocked(itemDetail);

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

function makeResponse(itemKey: string): ItemDetailResponse {
  return {
    itemKey,
    item: {
      key: itemKey,
      name: '测试装备',
      imageUrl: `https://img.test/${itemKey}.png`,
      description: '描述原文',
      category: 'core',
      components: [],
      effects: null,
      statDescription: '',
    },
    stats: {
      totalCount: 100,
      winCount: 10,
      top4Count: 50,
      avgPlacement: 4.2,
      winRate: 0.1,
      top4Rate: 0.5,
    },
    champions: [],
    meta: { version: '19.1c', region: 'global', tier: 'PLATINUM+', season: 19 },
    cache: { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' },
  };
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

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useItemDetail', () => {
  it('key 为 null 停用；key / region / tier 变化重新请求并丢弃过期响应；空白 key 清空', async () => {
    const first = deferred<ItemDetailResponse>();
    const second = deferred<ItemDetailResponse>();
    itemDetailMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook<
      ReturnType<typeof useItemDetail>,
      { key: string | null; region: string; tier: string }
    >(({ key, region, tier }) => useItemDetail(key, { region, tier }), {
      wrapper,
      initialProps: { key: null as string | null, region: 'global', tier: 'PLATINUM+' },
    });
    expect(itemDetailMock).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);

    rerender({ key: 'A', region: 'global', tier: 'PLATINUM+' });
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
    expect(itemDetailMock).toHaveBeenLastCalledWith('A', { region: 'global', tier: 'PLATINUM+' });
    expect(result.current.loading).toBe(true);

    // region / tier 变化重新请求（同一 itemKey）
    rerender({ key: 'A', region: 'kr', tier: 'DIAMOND+' });
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
    expect(itemDetailMock).toHaveBeenLastCalledWith('A', { region: 'kr', tier: 'DIAMOND+' });
    expect(result.current.loading).toBe(true);

    const respSecond = makeResponse('A');
    await act(async () => {
      second.resolve(respSecond);
      await second.promise;
    });
    expect(result.current.data).toBe(respSecond);
    expect(result.current.loading).toBe(false);

    // 第一个（过期）响应晚到被丢弃
    const respFirst = makeResponse('A');
    await act(async () => {
      first.resolve(respFirst);
      await first.promise;
    });
    expect(result.current.data).toBe(respSecond);

    rerender({ key: '   ', region: 'kr', tier: 'DIAMOND+' });
    expect(result.current.data).toBeNull();
    expect(result.current.loading).toBe(false);
    await act(async () => {
      await result.current.reload();
    });
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
  });

  it('未传 region / tier 时只传 itemKey；key 变化重新请求', async () => {
    itemDetailMock.mockResolvedValue(makeResponse('B'));
    const { result, rerender } = renderHook<
      ReturnType<typeof useItemDetail>,
      { key: string | null }
    >(({ key }) => useItemDetail(key, {}), { wrapper, initialProps: { key: 'A' } });
    await flush();
    expect(itemDetailMock).toHaveBeenLastCalledWith('A', {});
    expect(result.current.data?.itemKey).toBe('B');

    itemDetailMock.mockResolvedValueOnce(makeResponse('C'));
    rerender({ key: 'C' });
    await flush();
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
    expect(itemDetailMock).toHaveBeenLastCalledWith('C', {});
    expect(result.current.data?.itemKey).toBe('C');
  });

  it('成功加载；reload 强制重新请求并保留最新参数；失败按前缀 toast', async () => {
    const resp1 = makeResponse('A');
    const resp2 = makeResponse('A');
    itemDetailMock.mockResolvedValueOnce(resp1).mockResolvedValueOnce(resp2);
    const { result } = renderHook(
      () => useItemDetail('A', { region: 'global', tier: 'ALL' }, '加载装备详情失败：'),
      { wrapper },
    );
    await flush();
    expect(result.current.data).toBe(resp1);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();

    await act(async () => {
      await result.current.reload();
    });
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
    expect(itemDetailMock).toHaveBeenLastCalledWith('A', { region: 'global', tier: 'ALL' });
    expect(result.current.data).toBe(resp2);

    itemDetailMock.mockRejectedValueOnce(new Error('详情炸了'));
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.error).toBe('详情炸了');
    expect(result.current.data).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(screen.getByText('加载装备详情失败：详情炸了')).toBeInTheDocument();
  });

  it('未传 errorToastPrefix 时失败不弹 toast', async () => {
    itemDetailMock.mockRejectedValueOnce(new Error('静默错误'));
    const { result } = renderHook(() => useItemDetail('A', {}), { wrapper });
    await flush();
    expect(result.current.error).toBe('静默错误');
    expect(screen.queryByText(/静默错误/)).toBeNull();
  });
});

describe('useItemDetailMap', () => {
  it('首次展开才请求（带 region/tier），成功后同 key 收起/展开不重复请求，toggleMore 切换 showAll', async () => {
    const pending = deferred<ItemDetailResponse>();
    itemDetailMock.mockReturnValueOnce(pending.promise);
    const { result } = renderHook(() => useItemDetailMap('global', 'ALL'));
    expect(result.current.entries).toEqual({});
    expect(result.current.getEntry('A')).toBeNull();
    expect(itemDetailMock).not.toHaveBeenCalled();

    act(() => {
      result.current.toggle('A');
    });
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
    expect(itemDetailMock).toHaveBeenLastCalledWith('A', { region: 'global', tier: 'ALL' });
    expect(result.current.entries.A).toMatchObject({
      open: true,
      showAll: false,
      loading: true,
      loaded: false,
      error: null,
      data: null,
    });

    const respA = makeResponse('A');
    await act(async () => {
      pending.resolve(respA);
      await pending.promise;
    });
    expect(result.current.getEntry('A')).toMatchObject({
      open: true,
      loading: false,
      loaded: true,
      error: null,
      data: respA,
    });

    act(() => {
      result.current.toggle('A');
    });
    expect(result.current.entries.A?.open).toBe(false);
    expect(result.current.entries.A?.data).toBe(respA);

    act(() => {
      result.current.toggle('A');
    });
    expect(result.current.entries.A?.open).toBe(true);
    expect(itemDetailMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.toggleMore('A');
    });
    expect(result.current.entries.A?.showAll).toBe(true);
    act(() => {
      result.current.toggleMore('A');
    });
    expect(result.current.entries.A?.showAll).toBe(false);

    act(() => {
      result.current.toggle('   ');
      result.current.toggleMore('   ');
      result.current.retry('   ');
    });
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
  });

  it('加载失败记录 error；retry 强制重新请求并恢复；多 key 独立', async () => {
    const failDeferred = deferred<ItemDetailResponse>();
    itemDetailMock.mockReturnValueOnce(failDeferred.promise);
    const { result } = renderHook(() => useItemDetailMap('global', 'ALL'));

    act(() => {
      result.current.toggle('B');
    });
    await act(async () => {
      failDeferred.reject(new Error('详情挂了'));
      await failDeferred.promise.catch(() => undefined);
    });
    expect(result.current.entries.B).toMatchObject({
      open: true,
      loading: false,
      loaded: false,
      error: '详情挂了',
      data: null,
    });

    const retryDeferred = deferred<ItemDetailResponse>();
    itemDetailMock.mockReturnValueOnce(retryDeferred.promise);
    act(() => {
      result.current.retry('B');
    });
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
    expect(itemDetailMock).toHaveBeenLastCalledWith('B', { region: 'global', tier: 'ALL' });
    expect(result.current.entries.B?.loading).toBe(true);
    expect(result.current.entries.B?.error).toBeNull();

    const respB = makeResponse('B');
    await act(async () => {
      retryDeferred.resolve(respB);
      await retryDeferred.promise;
    });
    expect(result.current.entries.B).toMatchObject({
      loading: false,
      loaded: true,
      error: null,
      data: respB,
    });

    const respB2 = makeResponse('B');
    itemDetailMock.mockResolvedValueOnce(respB2);
    act(() => {
      result.current.retry('B');
    });
    await flush();
    expect(itemDetailMock).toHaveBeenCalledTimes(3);
    expect(result.current.entries.B?.data).toBe(respB2);

    const pendingC = deferred<ItemDetailResponse>();
    itemDetailMock.mockReturnValueOnce(pendingC.promise);
    act(() => {
      result.current.toggle('C');
    });
    expect(result.current.entries.C?.loading).toBe(true);
    expect(result.current.entries.B?.loaded).toBe(true);
    await act(async () => {
      pendingC.resolve(makeResponse('C'));
      await pendingC.promise;
    });
    expect(result.current.entries.C?.loaded).toBe(true);
    expect(result.current.entries.B?.data).toBe(respB2);
    cleanup();
  });

  it('region / tier 变化后再次请求使用最新参数', async () => {
    itemDetailMock.mockResolvedValue(makeResponse('A'));
    const { result, rerender } = renderHook(
      ({ region, tier }: { region: string; tier: string }) => useItemDetailMap(region, tier),
      { initialProps: { region: 'global', tier: 'ALL' } },
    );
    act(() => {
      result.current.toggle('A');
    });
    await flush();
    expect(itemDetailMock).toHaveBeenLastCalledWith('A', { region: 'global', tier: 'ALL' });

    rerender({ region: 'kr', tier: 'DIAMOND+' });
    act(() => {
      result.current.retry('A');
    });
    await flush();
    expect(itemDetailMock).toHaveBeenLastCalledWith('A', { region: 'kr', tier: 'DIAMOND+' });
  });
});
