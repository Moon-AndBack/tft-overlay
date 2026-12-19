import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { CompDetailResponse } from '../../../types';
import { dataCache } from '../../../lib/dataCache';
import {
  CACHE_LIVE,
  META,
  deferred,
  flush,
  makeComp,
  makeCompsResponse,
  makeDetailResponse,
  makeSampleComps,
  makeTrait,
  readStatus,
  renderComps,
} from './helpers';

vi.mock('../../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api')>();
  return {
    ...actual,
    comps: vi.fn(),
    compDetail: vi.fn(),
    champions: vi.fn(),
    favoritesList: vi.fn(),
    favoritesSave: vi.fn(),
    favoritesRemove: vi.fn(),
  };
});

const compsMock = vi.mocked(api.comps);
const compDetailMock = vi.mocked(api.compDetail);
const championsMock = vi.mocked(api.champions);
const listMock = vi.mocked(api.favoritesList);
const saveMock = vi.mocked(api.favoritesSave);
const removeMock = vi.mocked(api.favoritesRemove);

beforeEach(() => {
  vi.resetAllMocks();
  dataCache.clearCache();
  listMock.mockResolvedValue({ favorites: [] });
  championsMock.mockResolvedValue({
    champions: [],
    meta: { patch: '19.2', version: '19.2', region: 'global', updatedAt: '2026-12-17T00:00:00.000Z' },
    cache: { fromCache: false, cachedAt: null },
  });
});

afterEach(() => {
  document.body.classList.remove('has-compare-bar');
});

describe('CompsPage 详情视图', () => {
  it('点卡片进详情：快照立即可见 + 站位 loading → 详情渲染；返回列表恢复滚动位置（同步 + rAF）', async () => {
    const comps = makeSampleComps();
    const target = comps[0];
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    const detailGate = deferred<CompDetailResponse>();
    compDetailMock.mockReturnValueOnce(detailGate.promise);

    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);

    try {
      const { container } = renderComps();
      await flush();
      const listScroll = container.querySelector('.page-scroll') as HTMLElement;
      expect(listScroll).not.toBeNull();
      listScroll.scrollTop = 240;

      fireEvent.click(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' }));

      // 详情壳：无 toolbar、detail-page、滚动归零
      expect(container.querySelector('.page.comps-page.detail-page')).not.toBeNull();
      expect(container.querySelector('.comps-toolbar')).toBeNull();
      expect(container.querySelectorAll('.page-scroll')).toHaveLength(1);
      const detailScroll = container.querySelector('.page-scroll') as HTMLElement;
      expect(detailScroll).not.toBe(listScroll);
      expect(detailScroll.scrollTop).toBe(0);

      // 快照立即可见 + 站位 loading
      const host = container.querySelector('.comp-detail-host .comp-detail');
      expect(host).not.toBeNull();
      expect(host).toHaveAttribute('data-comp-id', 'comp-s');
      expect(screen.getByRole('heading', { level: 2, name: '法师阿狸阵' })).toBeInTheDocument();
      const backBtn = screen.getByRole('button', { name: '← 返回阵容列表' });
      expect(backBtn).toHaveClass('btn', 'btn-ghost', 'btn-sm', 'detail-back');
      expect(screen.getByText('正在加载站位信息…')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 3, name: '羁绊' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 3, name: '主力棋子' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 3, name: '灵活位' })).toBeInTheDocument();
      expect(container.querySelector('.detail-hero')).not.toBeNull();
      expect(container.querySelector('.detail-hero .stat-grid-detail')).not.toBeNull();
      expect(compDetailMock).toHaveBeenCalledWith('comp-s', {
        region: 'global',
        tier: 'EMERALD+',
        window: '72',
      });

      // 详情 loading 状态：loading true，cache/meta 置空
      let status = readStatus(screen.getByTestId('shell-probe'));
      expect(status.loading).toBe(true);
      expect(status.error).toBeNull();
      expect(status.cache).toBeNull();
      expect(status.meta).toBeNull();

      await act(async () => {
        detailGate.resolve(makeDetailResponse(target));
        await Promise.resolve();
      });
      await flush();

      expect(screen.queryByText('正在加载站位信息…')).toBeNull();
      const pos = container.querySelector('.positioning-section');
      expect(pos).not.toBeNull();
      expect(pos).toHaveTextContent('站位参考');
      expect(pos?.querySelector('.board')).not.toBeNull();
      expect(pos?.querySelector('.board-cell.is-occupied')).not.toBeNull();
      status = readStatus(screen.getByTestId('shell-probe'));
      expect(status.loading).toBe(false);
      expect(status.error).toBeNull();
      expect(status.cache).toEqual(CACHE_LIVE);
      expect(status.meta).toEqual(META);
      expect(container.querySelector('.comps-toolbar')).toBeNull();

      // 返回列表：工具栏恢复、滚动同步恢复 + rAF 再恢复
      fireEvent.click(screen.getByRole('button', { name: '← 返回阵容列表' }));
      expect(container.querySelector('.comps-toolbar')).not.toBeNull();
      expect(container.querySelector('.page.comps-page.detail-page')).toBeNull();
      const restored = container.querySelector('.page-scroll') as HTMLElement;
      expect(restored).not.toBeNull();
      expect(restored.scrollTop).toBe(240);
      restored.scrollTop = 0;
      const lastRaf = rafCallbacks[rafCallbacks.length - 1];
      expect(typeof lastRaf).toBe('function');
      act(() => {
        lastRaf(16);
      });
      expect(restored.scrollTop).toBe(240);
      expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
      const listStatus = readStatus(screen.getByTestId('shell-probe'));
      expect(listStatus.loading).toBe(false);
      expect(listStatus.error).toBeNull();
      expect(listStatus.cache).toEqual(CACHE_LIVE);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('详情羁绊 chip 的 data-tooltip 含简介与当前/下一档效果，并清洗 %i: 占位符为中文', async () => {
    const comp = makeComp({
      id: 'comp-effects',
      name: '编舞师测试阵',
      traits: [
        makeTrait({
          key: 'DA_Choreographer19',
          name: '编舞师',
          count: 3,
          style: 'silver',
          description: '友军获得护盾；其他友军获得 %i:scaleDA%。',
          levels: [
            { count: 2, description: '(2)6% %i:scaleDA%' },
            { count: 3, description: '(3)9% %i:scaleDA%' },
            { count: 4, description: '(4)13% %i:scaleDA%' },
          ],
        }),
      ],
    });
    compsMock.mockResolvedValue(makeCompsResponse([comp]));
    compDetailMock.mockResolvedValue(makeDetailResponse(comp));
    const { container } = renderComps();
    await flush();

    fireEvent.click(screen.getByRole('button', { name: '编舞师测试阵，点击查看详情' }));
    await flush();

    const chip = container.querySelector('.comp-detail .detail-section .trait-chip-lg');
    expect(chip).not.toBeNull();
    expect(chip).toHaveAttribute(
      'data-tooltip',
      [
        '编舞师 · 白银 · 3',
        '友军获得护盾；其他友军获得 （伤害增幅）。',
        '当前档位（3）：(3)9% （伤害增幅）',
        '下一档（4）：(4)13% （伤害增幅）',
      ].join('\n'),
    );
    expect(chip).not.toHaveAttribute('title');
    expect(chip?.querySelector('.trait-name')).toHaveTextContent('编舞师');
    expect(chip?.querySelector('.trait-count')).toHaveTextContent('3');
  });

  it('详情头卡渲染需求徽章：快照立即可见，详情响应后仍显示（title=description）', async () => {
    const comp = makeComp({
      id: 'comp-s',
      name: '法师阿狸阵',
      rank: 3,
      requirementBadges: [
        {
          type: 'augment',
          key: 'DA_Sett19_HeroAugment',
          name: '爆梗重拳',
          imageUrl: 'https://img.test/aug.png',
          description: '获得1个【瑟提】。',
        },
        {
          type: 'emblem',
          key: 'DA_Oceansong19_Emblem',
          name: '海之歌纹章',
          imageUrl: '',
          description: '携带者获得【海之歌】羁绊。',
        },
      ],
    });
    compsMock.mockResolvedValue(makeCompsResponse([comp]));
    compDetailMock.mockResolvedValue(makeDetailResponse(comp));
    const { container } = renderComps();
    await flush();

    fireEvent.click(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' }));
    const instant = Array.from(container.querySelectorAll('.detail-hero .req-badge'));
    expect(instant.map((el) => el.querySelector('.req-badge-text')?.textContent)).toEqual([
      '英雄强化 · 爆梗重拳',
      '必备：海之歌纹章',
    ]);
    expect(instant[0]).toHaveAttribute('title', '获得1个【瑟提】。');
    expect(instant[1]).toHaveAttribute('title', '携带者获得【海之歌】羁绊。');

    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(1);
    const loaded = Array.from(container.querySelectorAll('.detail-hero .req-badge'));
    expect(loaded.map((el) => el.querySelector('.req-badge-text')?.textContent)).toEqual([
      '英雄强化 · 爆梗重拳',
      '必备：海之歌纹章',
    ]);
    expect(loaded[0]).toHaveAttribute('title', '获得1个【瑟提】。');
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();
  });

  it('详情缓存：再次打开已加载过的详情命中缓存，不重复请求', async () => {
    const comps = makeSampleComps();
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    compDetailMock.mockResolvedValue(makeDetailResponse(comps[0]));
    const { container } = renderComps();
    await flush();

    fireEvent.click(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' }));
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '← 返回阵容列表' }));
    fireEvent.click(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' }));
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();
  });

  it('详情收藏/对比：toast 文案与状态切换；对比篮满 3 提示满额；清空后可加入/移出', async () => {
    const comps = [...makeSampleComps(), makeComp({ id: 'comp-4', name: '第四阵容', tier: 'B' })];
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    saveMock.mockResolvedValueOnce({ favorites: [{ comp: comps[0], savedAt: '2026-12-17T08:00:00Z' }] });
    removeMock.mockResolvedValueOnce({ favorites: [] });
    compDetailMock.mockResolvedValue(makeDetailResponse(comps[0]));
    renderComps();
    await flush();

    // 先在列表选满 3 个（不含 comp-s）
    for (const c of [comps[1], comps[2], comps[3]]) {
      const card = screen.getByRole('button', { name: `${c.name}，点击查看详情` });
      fireEvent.click(within(card).getByRole('button', { name: '+ 对比' }));
    }
    expect(screen.getByRole('region', { name: '对比篮' })).toHaveTextContent('对比篮已选 3 / 3');

    fireEvent.click(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' }));
    await flush();

    const cmpAdd = screen.getByRole('button', { name: '+ 加入对比篮' });
    expect(cmpAdd).toHaveClass('detail-btn', 'cmp-btn');
    expect(cmpAdd).toHaveAttribute('aria-pressed', 'false');
    expect(cmpAdd).toHaveAttribute('title', '对比篮已满（最多 3 个阵容）');
    fireEvent.click(cmpAdd);
    expect(screen.getByText('对比篮最多 3 个阵容，请先移出部分阵容')).toHaveClass('toast-warn');
    expect(screen.getByRole('button', { name: '+ 加入对比篮' })).toBeInTheDocument();

    // 清空对比篮后可加入
    const bar = screen.getByRole('region', { name: '对比篮' });
    fireEvent.click(within(bar).getByRole('button', { name: '清空' }));
    expect(bar).toHaveAttribute('hidden');
    const cmpReady = screen.getByRole('button', { name: '+ 加入对比篮' });
    expect(cmpReady).toHaveAttribute('title', '加入对比篮（最多 3 个）');
    fireEvent.click(cmpReady);
    const cmpActive = screen.getByRole('button', { name: '✓ 已在对比篮' });
    expect(cmpActive).toHaveClass('cmp-btn', 'is-active');
    expect(cmpActive).toHaveAttribute('aria-pressed', 'true');
    expect(cmpActive).toHaveAttribute('title', '点击移出对比篮');
    expect(bar).not.toHaveAttribute('hidden');
    expect(bar).toHaveTextContent('对比篮已选 1 / 3');
    fireEvent.click(cmpActive);
    expect(screen.getByRole('button', { name: '+ 加入对比篮' })).toBeInTheDocument();
    expect(bar).toHaveAttribute('hidden');

    // 收藏 / 取消收藏
    const fav = screen.getByRole('button', { name: '☆ 收藏' });
    expect(fav).toHaveClass('detail-btn', 'fav-btn');
    expect(fav).toHaveAttribute('aria-pressed', 'false');
    expect(fav).toHaveAttribute('title', '收藏该阵容');
    fireEvent.click(fav);
    await flush();
    expect(screen.getByText('已收藏阵容')).toHaveClass('toast-success');
    const favActive = screen.getByRole('button', { name: '★ 已收藏' });
    expect(favActive).toHaveClass('fav-btn', 'is-active');
    expect(favActive).toHaveAttribute('aria-pressed', 'true');
    expect(favActive).toHaveAttribute('title', '点击取消收藏');
    fireEvent.click(favActive);
    await flush();
    expect(screen.getByText('已取消收藏')).toHaveClass('toast-info');
    expect(screen.getByRole('button', { name: '☆ 收藏' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('详情失败：仍显示快照，站位区错误可重试 + toast 文案对齐；重试失败与成功', async () => {
    const comps = makeSampleComps();
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    compDetailMock
      .mockRejectedValueOnce(new Error('详情炸了'))
      .mockRejectedValueOnce(new Error('重试也炸'))
      .mockResolvedValueOnce(makeDetailResponse(comps[0]));
    const { container } = renderComps();
    await flush();

    fireEvent.click(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' }));
    await flush();

    expect(screen.getByText('加载阵容详情失败：详情炸了')).toHaveClass('toast-error');
    expect(screen.getByRole('heading', { level: 2, name: '法师阿狸阵' })).toBeInTheDocument();
    const pos = container.querySelector('.positioning-section') as HTMLElement;
    expect(pos).toHaveTextContent('站位信息加载失败：详情炸了');
    const retryBtn = within(pos).getByRole('button', { name: '重试' });
    let status = readStatus(screen.getByTestId('shell-probe'));
    expect(status.loading).toBe(false);
    expect(status.error).toBe('详情炸了');
    expect(status.cache).toBeNull();
    expect(status.meta).toBeNull();

    fireEvent.click(retryBtn);
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('加载阵容详情失败：重试也炸')).toHaveClass('toast-error');
    expect(container.querySelector('.positioning-section')).toHaveTextContent(
      '站位信息加载失败：重试也炸',
    );
    expect(screen.getByRole('heading', { level: 2, name: '法师阿狸阵' })).toBeInTheDocument();

    fireEvent.click(
      within(container.querySelector('.positioning-section') as HTMLElement).getByRole('button', {
        name: '重试',
      }),
    );
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(3);
    expect(container.querySelector('.positioning-section .board')).not.toBeNull();
    status = readStatus(screen.getByTestId('shell-probe'));
    expect(status.error).toBeNull();
    expect(status.cache).toEqual(CACHE_LIVE);
  });

  it('全局刷新：列表强制重拉 comps；详情强制重拉 compDetail（不重拉列表）', async () => {
    const comps = makeSampleComps();
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    compDetailMock.mockResolvedValue(makeDetailResponse(comps[0]));
    renderComps();
    await flush();
    expect(compsMock).toHaveBeenCalledTimes(1);
    expect(compDetailMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '全局刷新探测' }));
    await flush();
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(compDetailMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' }));
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '全局刷新探测' }));
    await flush();
    expect(compDetailMock).toHaveBeenCalledTimes(2);
    expect(compDetailMock).toHaveBeenLastCalledWith('comp-s', {
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
    });
    expect(compsMock).toHaveBeenCalledTimes(2);
  });
});
