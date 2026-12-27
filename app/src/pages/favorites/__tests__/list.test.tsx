import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useLayoutEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FavoritesResponse } from '../../../types';
import * as api from '../../../api';
import { formatDateTime } from '../../../lib/format';
import { dataCache } from '../../../lib/dataCache';
import { useShell } from '../../../state/shell/ShellProvider';
import { FavoritesPage } from '..';
import { makeComp, makeEntry, makeStats, makeTrait, makeUnit } from './fixtures';
import {
  TestProviders,
  deferred,
  flush,
  renderFavoritesPage,
  toastTexts,
} from './harness';
import type { ProbeBox } from './harness';

vi.mock('../../../api', () => ({
  favoritesList: vi.fn(),
  favoritesSave: vi.fn(),
  favoritesRemove: vi.fn(),
  compDetail: vi.fn(),
  champions: vi.fn(),
}));

const favoritesListMock = vi.mocked(api.favoritesList);
const favoritesRemoveMock = vi.mocked(api.favoritesRemove);
const championsMock = vi.mocked(api.champions);

function makeTenUnitsComp() {
  const units = Array.from({ length: 10 }, (_, index) =>
    makeUnit({
      key: `U${index}`,
      name: `英雄${index + 1}`,
      cost: (index % 5) + 1,
      isCore: index === 0,
    }),
  );
  return makeComp({
    id: 'a',
    name: '阵容甲',
    tier: 'S',
    stats: makeStats({ avgPlacement: 4.12, top4Rate: 0.52, winRate: 0.15, pickRate: 0.08, count: 1234 }),
    cost: 24,
    level: 9,
    rank: 3,
    units,
    traits: [makeTrait({ key: 'T1', name: '羁绊一' })],
  });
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

describe('收藏列表：加载 / 错误 / 空态', () => {
  it('首次挂载先显示 loading（spinner + 2 骨架卡），成功后显示摘要、收藏卡与本地状态', async () => {
    const compA = makeTenUnitsComp();
    const compB = makeComp({ id: 'b', name: '阵容乙', tier: 'B', units: [], traits: [] });
    const pending = deferred<FavoritesResponse>();
    favoritesListMock.mockReturnValueOnce(pending.promise);

    const { container, probes } = renderFavoritesPage();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('正在读取收藏…')).toBeInTheDocument();
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(2);
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0]).toHaveTextContent('大数据收藏');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveTextContent('我的创建');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('button', { name: '+ 创建' })).toBeInTheDocument();
    expect(probes.shell?.status.loading).toBe(true);

    await act(async () => {
      pending.resolve({ favorites: [makeEntry(compA, '2026-12-17T08:00:00.000Z'), makeEntry(compB, '')] });
    });
    await flush();

    expect(screen.getByText(/共/)).toHaveTextContent('共 2 个收藏 · 点击卡片或“查看”打开详情');
    expect(screen.getByRole('button', { name: '阵容对比' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')[0].querySelector('.segment-count')).toHaveTextContent('2');
    expect(container.querySelectorAll('.fav-card')).toHaveLength(2);

    const cardA = screen.getByRole('button', { name: '阵容甲，点击查看详情' });
    expect(cardA.tagName).toBe('ARTICLE');
    expect(cardA).toHaveClass('comp-card', 'fav-card', 'tier-edge-S');
    expect(cardA).toHaveAttribute('tabindex', '0');
    expect(cardA.querySelector('.tier-badge')).toHaveTextContent('S');
    expect(cardA.querySelector('.comp-name')).toHaveTextContent('阵容甲');
    const tags = Array.from(cardA.querySelectorAll('.comp-tags .tag')).map((el) => el.textContent);
    expect(tags).toEqual(['费用 24', '等级 9', '运营']);
    const savedText = '收藏于 ' + formatDateTime('2026-12-17T08:00:00.000Z');
    expect(cardA.querySelector('.fav-saved')).toHaveTextContent(savedText);
    expect(cardA.querySelector('.fav-saved')).toHaveAttribute('title', '2026-12-17T08:00:00.000Z');
    expect(cardA.querySelectorAll('.stat-grid-card .stat-tile')).toHaveLength(5);
    expect(cardA.querySelectorAll('.unit-strip .unit-avatar')).toHaveLength(8);
    expect(cardA.querySelector('.unit-more')).toHaveTextContent('+2');
    expect(cardA.querySelector('.unit-more')).toHaveAttribute('title', '还有 2 个英雄未显示');
    expect(cardA.querySelector('.unit-strip-count')).toHaveTextContent('10 个英雄');
    expect(within(cardA).getByRole('button', { name: '移除' })).toBeEnabled();

    const cardB = screen.getByRole('button', { name: '阵容乙，点击查看详情' });
    expect(cardB.querySelector('.fav-saved')).toHaveTextContent('收藏时间未知');
    expect(cardB.querySelector('.fav-saved')).toHaveAttribute('title', '');
    expect(cardB.querySelector('.unit-strip')).toBeNull();
    expect(cardB.querySelectorAll('.comp-card-traits')).toHaveLength(0);

    expect(probes.shell?.status).toMatchObject({
      loading: false,
      error: null,
      local: true,
      label: '本地收藏',
    });
    expect(toastTexts()).toEqual([]);
  });

  it('读取失败显示错误态 + 重试按钮 + toast，重试成功后恢复列表', async () => {
    favoritesListMock
      .mockRejectedValueOnce(new Error('本地读取失败'))
      .mockResolvedValueOnce({ favorites: [makeEntry(makeComp({ id: 'ok', name: '重试成功阵容' }))] });

    const { probes } = renderFavoritesPage();
    await flush();

    expect(screen.getByText('读取收藏失败')).toBeInTheDocument();
    expect(screen.getByText('本地读取失败')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(toastTexts()).toContain('读取收藏失败：本地读取失败');
    expect(probes.shell?.status).toMatchObject({
      loading: false,
      error: '本地读取失败',
      local: false,
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(favoritesListMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('正在读取收藏…')).toBeInTheDocument();
    await flush();

    expect(screen.getByRole('button', { name: '重试成功阵容，点击查看详情' })).toBeInTheDocument();
    expect(screen.queryByText('读取收藏失败')).toBeNull();
    expect(probes.shell?.status).toMatchObject({ loading: false, error: null, local: true });
  });

  it('空态文案与「去阵容页」按钮跳转 comps', async () => {
    favoritesListMock.mockResolvedValueOnce({ favorites: [] });
    const { probes } = renderFavoritesPage();
    await flush();

    expect(screen.getByText('还没有收藏，去阵容页收藏喜欢的阵容吧')).toBeInTheDocument();
    expect(
      screen.getByText('在阵容列表或详情页点击「收藏」，收藏的阵容会保存在本地，可随时回来查看或对比。'),
    ).toBeInTheDocument();
    const go = screen.getByRole('button', { name: '去阵容页' });
    expect(probes.shell?.activePage).toBe('favorites');
    fireEvent.click(go);
    expect(probes.shell?.activePage).toBe('comps');
  });
});

describe('收藏列表：移除与已加载复用', () => {
  it('点击移除不会打开详情：调用 favoritesRemove、toast，并刷新列表与顶部数量', async () => {
    const compA = makeComp({ id: 'a', name: '阵容甲' });
    const compB = makeComp({ id: 'b', name: '阵容乙' });
    favoritesListMock.mockResolvedValueOnce({
      favorites: [makeEntry(compA), makeEntry(compB)],
    });
    const pendingRemove = deferred<FavoritesResponse>();
    favoritesRemoveMock.mockReturnValueOnce(pendingRemove.promise);

    const { container, probes } = renderFavoritesPage();
    await flush();

    const cardA = screen.getByRole('button', { name: '阵容甲，点击查看详情' });
    fireEvent.click(within(cardA).getByRole('button', { name: '移除' }));
    expect(favoritesRemoveMock).toHaveBeenCalledTimes(1);
    expect(favoritesRemoveMock).toHaveBeenCalledWith('a');
    expect(within(cardA).getByRole('button', { name: '移除' })).toBeDisabled();
    expect(probes.shell?.activePage).toBe('favorites');
    expect(container.querySelector('.comp-detail')).toBeNull();

    await act(async () => {
      pendingRemove.resolve({ favorites: [makeEntry(compB)] });
    });
    await flush();

    expect(toastTexts()).toContain('已移除收藏');
    expect(screen.queryByRole('button', { name: '阵容甲，点击查看详情' })).toBeNull();
    expect(screen.getByRole('button', { name: '阵容乙，点击查看详情' })).toBeInTheDocument();
    expect(screen.getByText(/共/)).toHaveTextContent('共 1 个收藏');
    expect(screen.getAllByRole('tab')[0].querySelector('.segment-count')).toHaveTextContent('1');
    expect(container.querySelector('.comp-detail')).toBeNull();
  });

  it('移除失败 toast 错误并保留卡片', async () => {
    const compA = makeComp({ id: 'a', name: '阵容甲' });
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(compA)] });
    favoritesRemoveMock.mockRejectedValueOnce(new Error('磁盘只读'));

    renderFavoritesPage();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: '移除' }));
    await flush();

    expect(toastTexts()).toContain('移除收藏失败：磁盘只读');
    expect(screen.getByRole('button', { name: '阵容甲，点击查看详情' })).toBeInTheDocument();
  });

  it('已加载后切到对比再切回不重复请求，切换视图滚动归零', async () => {
    favoritesListMock.mockResolvedValueOnce({
      favorites: [makeEntry(makeComp({ id: 'a', name: '阵容甲' }))],
    });
    renderFavoritesPage();
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);

    const scroller = document.querySelector<HTMLElement>('.page-scroll');
    expect(scroller).not.toBeNull();
    scroller!.scrollTop = 140;

    fireEvent.click(screen.getByRole('button', { name: '阵容对比' }));
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(scroller!.scrollTop).toBe(0);
    expect(screen.getByRole('tab', { name: /大数据收藏/ })).toHaveAttribute('aria-selected', 'true');

    scroller!.scrollTop = 80;
    fireEvent.click(screen.getByRole('tab', { name: /大数据收藏/ }));
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(scroller!.scrollTop).toBe(0);
    expect(screen.getByRole('button', { name: '阵容甲，点击查看详情' })).toBeInTheDocument();
  });

  it('列表视图全局刷新强制重拉收藏并更新列表', async () => {
    const compA = makeComp({ id: 'a', name: '旧阵容甲' });
    const compB = makeComp({ id: 'b', name: '新阵容乙' });
    favoritesListMock
      .mockResolvedValueOnce({ favorites: [makeEntry(compA)] })
      .mockResolvedValueOnce({ favorites: [makeEntry(compA), makeEntry(compB)] });
    const { probes } = renderFavoritesPage();
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/共/)).toHaveTextContent('共 1 个收藏');

    await act(async () => {
      await probes.shell?.refreshCurrent();
    });
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/共/)).toHaveTextContent('共 2 个收藏');
    expect(screen.getByRole('button', { name: '新阵容乙，点击查看详情' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')[0].querySelector('.segment-count')).toHaveTextContent('2');
  });

  it('页面卸载重挂后复用 Provider 中已加载的收藏，不再请求', async () => {
    const compA = makeComp({ id: 'a', name: '阵容甲' });
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(compA)] });
    const probes: ProbeBox = { shell: null, compare: null, favorites: null, filters: null };

    function SwitchHost() {
      const shell = useShell();
      const [show, setShow] = useState(true);
      useLayoutEffect(() => {
        shell.navigate('favorites', {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return (
        <>
          <button type="button" onClick={() => setShow((prev) => !prev)}>
            toggle-page
          </button>
          {show ? <FavoritesPage /> : null}
        </>
      );
    }

    render(
      <TestProviders probes={probes}>
        <SwitchHost />
      </TestProviders>,
    );
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '阵容甲，点击查看详情' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'toggle-page' }));
    expect(screen.queryByRole('button', { name: '阵容甲，点击查看详情' })).toBeNull();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'toggle-page' }));
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '阵容甲，点击查看详情' })).toBeInTheDocument();
    expect(probes.favorites?.loaded).toBe(true);
  });
});
