import { useLayoutEffect, useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comp, CompDetailResponse, FavoritesResponse, Positioning } from '../../../types';
import * as api from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { useShell } from '../../../state/shell/ShellProvider';
import { FavoritesPage } from '..';
import { makeComp, makeDetailResponse, makeEntry, makePositioning, makeStats, makeTrait, makeUnit } from './fixtures';
import { TestProviders, deferred, flush, renderFavoritesPage, toastTexts } from './harness';
import { DEFAULT_FILTERS } from '../../../lib/filters';

vi.mock('../../../api', () => ({
  favoritesList: vi.fn(),
  favoritesSave: vi.fn(),
  favoritesRemove: vi.fn(),
  compDetail: vi.fn(),
  champions: vi.fn(),
}));

const favoritesListMock = vi.mocked(api.favoritesList);
const favoritesRemoveMock = vi.mocked(api.favoritesRemove);
const favoritesSaveMock = vi.mocked(api.favoritesSave);
const compDetailMock = vi.mocked(api.compDetail);
const championsMock = vi.mocked(api.champions);

function mustEl<T extends Element>(el: T | null): T {
  if (!el) throw new Error('期望元素存在，但未找到');
  return el;
}

function snapshotComp(overrides: Partial<Comp> = {}): Comp {
  return makeComp({
    id: 'fav-1',
    name: '收藏快照阵容',
    tier: 'S',
    stats: makeStats({ avgPlacement: 3.75, top4Rate: 0.55, winRate: 0.18, pickRate: 0.09, count: 3210 }),
    cost: 27,
    level: 9,
    units: [
      makeUnit({ key: 'U1', name: '主力甲', role: 'carry', isCore: true, star: 3 }),
      makeUnit({ key: 'U2', name: '主力乙', role: 'tank', star: 2 }),
    ],
    traits: [makeTrait({ key: 'T1', name: '测试羁绊', count: 2 })],
    ...overrides,
  });
}

function positioningWithU1(): Positioning {
  return makePositioning({
    units: [
      {
        championKey: 'U1',
        name: '主力甲',
        cell: 0,
        concentration: 1,
        sampleN: 20,
        cost: 3,
        unlock: [],
      },
    ],
  });
}

function detailResp(comp: Comp, name: string, cacheAt = '2026-12-17T09:00:00.000Z'): CompDetailResponse {
  const liveComp = { ...comp, name, stats: makeStats({ avgPlacement: 2.5, top4Rate: 0.66, winRate: 0.25, pickRate: 0.12, count: 5000 }) };
  return makeDetailResponse(liveComp, {
    positioning: positioningWithU1(),
    cache: { fromCache: false, cachedAt: cacheAt },
  });
}

async function renderDetail(
  options: Parameters<typeof renderFavoritesPage>[0] = {},
): Promise<Awaited<ReturnType<typeof renderFavoritesPage>>> {
  const utils = renderFavoritesPage(options);
  await flush();
  const card = screen.getByRole('button', { name: /点击查看详情/ });
  fireEvent.click(card);
  return utils;
}

beforeEach(() => {
  vi.clearAllMocks();
  dataCache.clearCache();
  championsMock.mockResolvedValue({
    champions: [],
    meta: { patch: '19.2', version: '19.2', region: 'global', updatedAt: '2026-12-17T00:00:00.000Z' },
    cache: { fromCache: false, cachedAt: null },
  });
});

describe('收藏详情：快照优先，再补站位（命中缓存复用）', () => {
  it('打开详情立即显示收藏快照与站位加载态；补详情后展示详情 comp 与棋盘；返回恢复列表滚动；重开命中缓存', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    const pending = deferred<CompDetailResponse>();
    compDetailMock.mockReturnValueOnce(pending.promise);
    const response = detailResp(snap, '详情返回阵容');

    const { container, probes } = renderFavoritesPage();
    await flush();

    const scroller = container.querySelector<HTMLElement>('.page-scroll');
    expect(scroller).not.toBeNull();
    scroller!.scrollTop = 180;
    expect(container.querySelector('.comp-detail')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '收藏快照阵容，点击查看详情' }));

    // 打开详情：快照立即可见 + 站位加载中；顶部 Segmented 隐藏；滚动归零
    expect(container.querySelector('.page.favorites-page.fav-detail-page')).not.toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: '收藏快照阵容' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '← 返回收藏' })).toHaveClass('btn', 'btn-ghost', 'btn-sm', 'detail-back');
    const favBtn = screen.getByRole('button', { name: '★ 已收藏' });
    expect(favBtn).toHaveClass('detail-btn', 'fav-btn', 'is-active');
    expect(favBtn).toHaveAttribute('aria-pressed', 'true');
    expect(favBtn).toHaveAttribute('title', '点击取消收藏');
    const cmpBtn = screen.getByRole('button', { name: '+ 加入对比篮' });
    expect(cmpBtn).toHaveAttribute('aria-pressed', 'false');
    expect(cmpBtn).toHaveAttribute('title', '加入对比篮（最多 3 个）');
    expect(screen.getByText('正在加载站位信息…')).toBeInTheDocument();
    expect(screen.getByText('主力棋子')).toBeInTheDocument();
    expect(screen.getByText('主力甲')).toBeInTheDocument();
    expect(container.querySelector('.detail-section .trait-chip-lg')).toHaveTextContent('测试羁绊');
    expect(compDetailMock).toHaveBeenCalledTimes(1);
    expect(compDetailMock).toHaveBeenCalledWith('fav-1', {
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
    });
    expect(scroller!.scrollTop).toBe(0);
    expect(probes.shell?.status).toMatchObject({
      loading: false,
      error: null,
      local: true,
      label: '本地收藏',
    });
    expect(toastTexts()).toEqual([]);

    // 补详情成功：详情 comp 覆盖快照，站位棋盘出现，状态栏使用响应 cache/meta
    await act(async () => {
      pending.resolve(response);
    });
    await flush();

    expect(screen.getByRole('heading', { level: 2, name: '详情返回阵容' })).toBeInTheDocument();
    expect(screen.queryByText('正在加载站位信息…')).toBeNull();
    expect(screen.queryByText('站位信息加载失败：详情接口挂了')).toBeNull();
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();
    expect(screen.getByText('站位参考')).toBeInTheDocument();
    expect(dataCache.getCompDetail(DEFAULT_FILTERS, 'fav-1')?.response).toBe(response);
    expect(probes.shell?.status).toMatchObject({
      loading: false,
      error: null,
      cache: response.cache,
      meta: response.meta,
      local: false,
      label: '',
    });
    expect(toastTexts()).toEqual([]);

    // 返回列表：恢复进入详情前保存的滚动位置，状态回到本地收藏
    scroller!.scrollTop = 50;
    fireEvent.click(screen.getByRole('button', { name: '← 返回收藏' }));
    expect(container.querySelector('.comp-detail')).toBeNull();
    expect(screen.getByRole('button', { name: '收藏快照阵容，点击查看详情' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /我的收藏/ })).toBeInTheDocument();
    expect(scroller!.scrollTop).toBe(180);
    expect(probes.shell?.status).toMatchObject({ loading: false, error: null, local: true, label: '本地收藏' });

    // 再次打开同一收藏：命中 dataCache，不再请求 compDetail
    fireEvent.click(screen.getByRole('button', { name: '收藏快照阵容，点击查看详情' }));
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 2, name: '详情返回阵容' })).toBeInTheDocument();
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();
    expect(probes.shell?.status.cache).toEqual(response.cache);
    expect(probes.shell?.status.local).toBe(false);
  });

  it('键盘 Enter / Space 可打开收藏详情（移除按钮键盘事件不误触）', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    compDetailMock.mockResolvedValue(detailResp(snap, '详情返回阵容'));
    const { container } = renderFavoritesPage();
    await flush();

    const card = screen.getByRole('button', { name: '收藏快照阵容，点击查看详情' });
    fireEvent.keyDown(within(card).getByRole('button', { name: '移除' }), { key: 'Enter' });
    expect(container.querySelector('.comp-detail')).toBeNull();
    expect(favoritesRemoveMock).not.toHaveBeenCalled();

    fireEvent.keyDown(card, { key: 'Enter' });
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: '详情返回阵容' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '← 返回收藏' }));
    fireEvent.keyDown(screen.getByRole('button', { name: '收藏快照阵容，点击查看详情' }), { key: ' ' });
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: '详情返回阵容' })).toBeInTheDocument();
  });
});

describe('收藏详情：补详情失败仅站位区错误 + 重试，不 toast', () => {
  it('失败时保留收藏快照，站位区显示错误与重试，状态保持本地收藏且无 toast；重试成功恢复棋盘', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    const okResponse = detailResp(snap, '详情恢复阵容');
    compDetailMock.mockRejectedValueOnce(new Error('详情接口挂了')).mockResolvedValueOnce(okResponse);

    const { container, probes } = await renderDetail();
    await flush();

    // 仍显示收藏快照（标题/主力/收藏按钮），不退出详情
    expect(container.querySelector('.comp-detail')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: '收藏快照阵容' })).toBeInTheDocument();
    expect(screen.getByText('主力甲')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '★ 已收藏' })).toBeInTheDocument();

    const positioning = mustEl(container.querySelector<HTMLElement>('.positioning-section'));
    expect(positioning).not.toBeNull();
    expect(positioning).toHaveTextContent('站位信息加载失败：详情接口挂了');
    expect(within(positioning).getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(container.querySelector('.positioning-section .board')).toBeNull();

    // 不 toast（尤其是共享 useCompDetailQuery 的「加载阵容详情失败」/ shell 刷新失败提示均不应出现）
    expect(toastTexts()).toEqual([]);
    expect(screen.queryByText(/加载阵容详情失败/)).toBeNull();
    expect(probes.favorites?.entries).toHaveLength(1);
    expect(probes.shell?.status).toMatchObject({
      loading: false,
      error: null,
      cache: null,
      meta: null,
      local: true,
      label: '本地收藏',
    });

    fireEvent.click(within(positioning).getByRole('button', { name: '重试' }));
    expect(compDetailMock).toHaveBeenCalledTimes(2);
    await flush();

    expect(screen.getByRole('heading', { level: 2, name: '详情恢复阵容' })).toBeInTheDocument();
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();
    expect(container.querySelector('.positioning-section')).not.toHaveTextContent('站位信息加载失败');
    expect(toastTexts()).toEqual([]);
    expect(probes.shell?.status).toMatchObject({ cache: okResponse.cache, meta: okResponse.meta, local: false });
  });

  it('详情请求挂起期间卸载页面后失败不弹 toast（卸载安全）', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    const pending = deferred<CompDetailResponse>();
    compDetailMock.mockReturnValueOnce(pending.promise);

    function UnmountHost() {
      const shell = useShell();
      const [show, setShow] = useState(true);
      useLayoutEffect(() => {
        shell.navigate('favorites', {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return (
        <>
          <button type="button" onClick={() => setShow(false)}>
            hide-page
          </button>
          {show ? <FavoritesPage /> : null}
        </>
      );
    }

    render(
      <TestProviders>
        <UnmountHost />
      </TestProviders>,
    );
    await flush();
    fireEvent.click(screen.getByRole('button', { name: '收藏快照阵容，点击查看详情' }));
    fireEvent.click(screen.getByRole('button', { name: 'hide-page' }));

    await act(async () => {
      pending.reject(new Error('卸载后失败'));
      await Promise.resolve();
    });
    await flush();
    // Providers 仍在，但页面已卸载：不会留下任何 toast
    expect(document.querySelector('#toast-root')).not.toBeNull();
    expect(toastTexts()).toEqual([]);
  });
});

describe('收藏详情：收藏 / 对比操作与 store 同步', () => {
  it('收藏按钮：取消收藏后详情保留并可重新收藏，按钮与 store 同步', async () => {
    const snap = snapshotComp();
    const response = detailResp(snap, '收藏快照阵容');
    const live = response.comp;
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    compDetailMock.mockResolvedValueOnce(response);

    const { container, probes } = await renderDetail();
    await flush();

    const pendingRemove = deferred<FavoritesResponse>();
    favoritesRemoveMock.mockReturnValueOnce(pendingRemove.promise);
    fireEvent.click(screen.getByRole('button', { name: '★ 已收藏' }));
    expect(favoritesRemoveMock).toHaveBeenCalledWith('fav-1');
    // 处理中：按钮禁用 + 文案“处理中…”
    const busyBtn = screen.getByRole('button', { name: '处理中…' });
    expect(busyBtn).toBeDisabled();
    expect(busyBtn).toHaveAttribute('title', '点击取消收藏');

    await act(async () => {
      pendingRemove.resolve({ favorites: [] });
    });
    await flush();

    expect(toastTexts()).toContain('已取消收藏');
    expect(probes.favorites?.entries).toEqual([]);
    // 取消收藏后仍停留在详情页，按钮变为未收藏
    expect(container.querySelector('.comp-detail')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: '收藏快照阵容' })).toBeInTheDocument();
    const addBtn = screen.getByRole('button', { name: '☆ 收藏' });
    expect(addBtn).toHaveAttribute('aria-pressed', 'false');
    expect(addBtn).toHaveAttribute('title', '收藏该阵容');
    expect(addBtn).not.toHaveClass('is-active');

    // 重新收藏：toggleFavorite 传入当前显示的 comp（详情响应 comp 优先）
    favoritesSaveMock.mockResolvedValueOnce({ favorites: [makeEntry(live, '2026-12-18T01:00:00.000Z')] });
    fireEvent.click(addBtn);
    expect(favoritesSaveMock).toHaveBeenCalledTimes(1);
    expect(favoritesSaveMock).toHaveBeenCalledWith(live);
    await flush();

    expect(toastTexts()).toContain('已收藏阵容');
    expect(probes.favorites?.entries).toHaveLength(1);
    expect(probes.favorites?.entries[0].comp.id).toBe('fav-1');
    expect(screen.getByRole('button', { name: '★ 已收藏' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '★ 已收藏' })).toHaveClass('is-active');

    // 返回列表：卡片与重新收藏后的名称同步
    fireEvent.click(screen.getByRole('button', { name: '← 返回收藏' }));
    expect(screen.getByRole('button', { name: '收藏快照阵容，点击查看详情' })).toBeInTheDocument();
    expect(screen.getByText(/共/)).toHaveTextContent('共 1 个收藏');
  });

  it('对比按钮：切换对比篮与 store 同步且不产生 toast', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    compDetailMock.mockResolvedValueOnce(detailResp(snap, '收藏快照阵容'));
    const otherA = makeComp({ id: 'o1', name: '篮一' });
    const otherB = makeComp({ id: 'o2', name: '篮二' });

    const { probes } = await renderDetail({ seedBasket: [otherA, otherB] });
    await flush();
    expect(probes.compare?.ids).toEqual(['o1', 'o2']);
    const addBtn = screen.getByRole('button', { name: '+ 加入对比篮' });
    expect(addBtn).toHaveAttribute('aria-pressed', 'false');
    expect(addBtn).toHaveAttribute('title', '加入对比篮（最多 3 个）');

    fireEvent.click(addBtn);
    expect(probes.compare?.ids).toEqual(['o1', 'o2', 'fav-1']);
    const activeBtn = screen.getByRole('button', { name: '✓ 已在对比篮' });
    expect(activeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(activeBtn).toHaveAttribute('title', '点击移出对比篮');
    expect(activeBtn).toHaveClass('is-active');
    expect(toastTexts()).toEqual([]);

    fireEvent.click(activeBtn);
    expect(probes.compare?.ids).toEqual(['o1', 'o2']);
    expect(screen.getByRole('button', { name: '+ 加入对比篮' })).toHaveAttribute('aria-pressed', 'false');
    expect(toastTexts()).toEqual([]);
  });

  it('对比篮已满 3 个时点击加入：toast 警告且不加入，按钮标题提示已满', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    compDetailMock.mockResolvedValueOnce(detailResp(snap, '收藏快照阵容'));
    const otherA = makeComp({ id: 'o1', name: '篮一' });
    const otherB = makeComp({ id: 'o2', name: '篮二' });
    const otherC = makeComp({ id: 'o3', name: '篮三' });

    const { container, probes } = await renderDetail({ seedBasket: [otherA, otherB, otherC] });
    await flush();
    expect(probes.compare?.ids).toEqual(['o1', 'o2', 'o3']);
    const fullAdd = screen.getByRole('button', { name: '+ 加入对比篮' });
    expect(fullAdd).toHaveAttribute('title', '对比篮已满（最多 3 个阵容）');
    fireEvent.click(fullAdd);
    expect(toastTexts()).toContain('对比篮最多 3 个阵容，请先移出部分阵容');
    expect(probes.compare?.ids).toEqual(['o1', 'o2', 'o3']);
    expect(container.querySelector('.comp-detail')).not.toBeNull();
    expect(screen.getByRole('button', { name: '+ 加入对比篮' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('收藏详情：全局刷新', () => {
  it('详情视图刷新强制重新请求 compDetail（绕过缓存）；刷新失败不 toast 且保持快照，重试可恢复', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    const first = detailResp(snap, '详情第一版', '2026-12-17T09:00:00.000Z');
    const second = detailResp(snap, '详情第二版', '2026-12-17T10:00:00.000Z');
    compDetailMock
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second)
      .mockRejectedValueOnce(new Error('详情刷新失败'))
      .mockResolvedValueOnce(first);

    const { container, probes } = await renderDetail();
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 2, name: '详情第一版' })).toBeInTheDocument();

    // 第一次全局刷新：强制绕过缓存，更新详情
    await act(async () => {
      await probes.shell?.refreshCurrent();
    });
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(2);
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 2, name: '详情第二版' })).toBeInTheDocument();
    expect(probes.shell?.status.cache).toEqual(second.cache);
    expect(toastTexts()).toEqual([]);

    // 第二次全局刷新失败：仅站位区错误，回退收藏快照，状态本地收藏，无 toast（含 shell 刷新失败 toast）
    await act(async () => {
      await probes.shell?.refreshCurrent();
    });
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('heading', { level: 2, name: '收藏快照阵容' })).toBeInTheDocument();
    expect(container.querySelector('.positioning-section')).toHaveTextContent('站位信息加载失败：详情刷新失败');
    expect(screen.queryByText(/刷新失败：/)).toBeNull();
    expect(toastTexts()).toEqual([]);
    expect(probes.shell?.status).toMatchObject({
      loading: false,
      error: null,
      cache: null,
      meta: null,
      local: true,
      label: '本地收藏',
    });

    // 点击站位区重试：强制重新请求并恢复
    fireEvent.click(
      within(mustEl(container.querySelector<HTMLElement>('.positioning-section'))).getByRole('button', { name: '重试' }),
    );
    expect(compDetailMock).toHaveBeenCalledTimes(4);
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: '详情第一版' })).toBeInTheDocument();
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();
    expect(toastTexts()).toEqual([]);
  });

  it('刷新失败后 useFavoriteActions 的详情收藏/对比操作仍可用（站点错误不阻塞其他按钮）', async () => {
    const snap = snapshotComp();
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(snap)] });
    compDetailMock.mockRejectedValueOnce(new Error('详情不可用'));
    const { probes } = await renderDetail();
    await flush();
    expect(probes.favorites?.entries).toHaveLength(1);
    expect(screen.getByRole('button', { name: '★ 已收藏' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ 加入对比篮' })).toBeInTheDocument();
  });
});
