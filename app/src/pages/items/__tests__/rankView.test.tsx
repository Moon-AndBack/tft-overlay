import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemStatsResponse } from '../../../types';
import { itemDetail, itemStats, itemsGuide } from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { formatDateTime } from '../../../lib/format';
import { deferred, flush, q, qa, renderItemsPage } from './helpers';
import {
  makeChampion,
  makeItemDetailResponse,
  makeStandardGuide,
  makeStat,
  makeStatChampion,
  makeStatsResponse,
  seedChampionCache,
} from './fixtures';
import type { StandardGuide } from './fixtures';

vi.mock('../../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api')>();
  return {
    ...actual,
    itemsGuide: vi.fn(),
    itemStats: vi.fn(),
    itemDetail: vi.fn(),
  };
});

const itemsGuideMock = vi.mocked(itemsGuide);
const itemStatsMock = vi.mocked(itemStats);
const itemDetailMock = vi.mocked(itemDetail);

function makeRankStats(): ItemStatsResponse {
  return makeStatsResponse(
    [
      makeStat({ key: 'F_IE', name: '无尽之刃', category: 'core', avgPlacement: 4.1, totalCount: 1200, winRate: 0.1, top4Rate: 0.45 }),
      makeStat({
        key: 'F_Gun',
        name: '海克斯枪刃',
        category: 'core',
        avgPlacement: 3.2,
        totalCount: 1500,
        winRate: 0.15,
        top4Rate: 0.6,
        champions: [
          makeStatChampion({ key: 'CH_Jhin', characterId: 'CH_Jhin', totalCount: 300 }),
          makeStatChampion({ key: 'CH_Other', characterId: 'CH_Other', totalCount: 120 }),
        ],
      }),
      makeStat({ key: 'F_Rab', name: '灭世者之帽', category: 'core', avgPlacement: 4.5, totalCount: 1000 }),
      makeStat({ key: 'F_Guinsoo', name: '鬼索的狂暴之刃', category: 'core', avgPlacement: 5.0, totalCount: 50 }),
      makeStat({ key: 'F_NoRecipe', name: '无配方核心', category: 'core', avgPlacement: 0, totalCount: 999 }),
      makeStat({
        key: 'F_Artifact',
        name: '收集者',
        category: 'artifact',
        avgPlacement: 4.0,
        totalCount: 2000,
        champions: [makeStatChampion({ key: 'CH_Missing', characterId: 'CH_Missing', totalCount: 50 })],
      }),
      makeStat({ key: 'F_Unc', name: '禁忌雕像', category: 'artifact', avgPlacement: 4.6, totalCount: 70 }),
      makeStat({ key: 'F_Radiant', name: '黎明核心', category: 'radiant', avgPlacement: 4.3, totalCount: 60 }),
      makeStat({ key: 'F_Support', name: '军团圣盾', category: 'support', avgPlacement: 4.4, totalCount: 40 }),
      makeStat({ key: 'F_Weird', name: '神秘装备', category: 'weird', avgPlacement: 3.9, totalCount: 30 }),
    ],
    {
      meta: { version: '19.2', region: 'global', tier: 'ALL', season: 19 },
      cache: { fromCache: false, cachedAt: '2026-12-17T08:05:00.000Z' },
    },
  );
}

function setupRank(opts: { guide?: StandardGuide; stats?: ItemStatsResponse } = {}) {
  const guide = opts.guide ?? makeStandardGuide();
  const stats = opts.stats ?? makeRankStats();
  itemsGuideMock.mockResolvedValue(guide.response);
  itemStatsMock.mockResolvedValue(stats);
  itemDetailMock.mockResolvedValue(makeItemDetailResponse());
  return { guide, stats };
}

function rankRows(container: HTMLElement): HTMLElement[] {
  return qa(container, '.item-rank-row');
}

function rankNames(container: HTMLElement): string[] {
  return qa(container, '.item-rank-row .item-rank-name').map((el) => el.textContent ?? '');
}

beforeEach(() => {
  dataCache.clearCache();
  itemsGuideMock.mockReset();
  itemStatsMock.mockReset();
  itemDetailMock.mockReset();
  seedChampionCache([
    makeChampion({ key: 'CH_Jhin', name: '烬', cost: 4, imageUrl: 'https://img.test/jhin.png' }),
  ]);
});

describe('排行视图：loading / 概览 / 分类计数 / 排序 / 行内容', () => {
  it('loading → 成功；概览、4 分类 tabs 计数、默认 avgPlacement 升序、前三高亮、低样本、热门英雄、指标与状态栏', async () => {
    const guide = makeStandardGuide();
    const stats = makeRankStats();
    const pending = deferred<ItemStatsResponse>();
    itemsGuideMock.mockResolvedValue(guide.response);
    itemStatsMock.mockReturnValueOnce(pending.promise);
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    const { box, container } = renderItemsPage();

    await screen.findByText('合成速查');
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    expect(screen.getByText('正在加载装备排行…')).toBeInTheDocument();
    expect(qa(container, '.skeleton-card')).toHaveLength(2);
    expect(q(container, '.comps-overview')).toHaveAttribute('hidden');
    expect(box.current?.status.loading).toBe(true);

    await act(async () => {
      pending.resolve(stats);
      await pending.promise;
    });
    await screen.findByRole('tab', { name: /成装/ });
    const overview = q(container, '.overview-line');
    expect(overview).toHaveTextContent('排行共 10 件装备');
    expect(overview).toHaveTextContent(`更新于 ${formatDateTime(stats.cache.cachedAt)}`);
    expect(overview).not.toHaveTextContent('区域');
    expect(overview).not.toHaveTextContent('段位');
    expect(box.current?.status.loading).toBe(false);
    expect(box.current?.status.error).toBeNull();
    expect(box.current?.status.cache).toEqual(stats.cache);
    expect(box.current?.status.meta).toEqual(stats.meta);

    const tabs = qa(container, '.items-rank-tabs .segment');
    expect(tabs.map((el) => el.textContent)).toEqual(['成装5', '神器2', '光明装备1', '纹章0']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('title', '成装排行（按平均名次升序）');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(q(container, '.items-rank-tabs')).toHaveAttribute('aria-label', '装备排行分类');

    const sortGroup = q(container, '.items-rank-sort');
    expect(sortGroup).toHaveAttribute('role', 'group');
    expect(sortGroup).toHaveAttribute('aria-label', '排行排序');
    const sortBtns = qa(sortGroup, '.rank-sort-btn');
    expect(sortBtns.map((el) => el.textContent)).toEqual(['平均名次↑', '胜率', '前四率', '场次']);
    expect(sortBtns.map((el) => el.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
    expect(q(sortGroup, '.rank-sort-dir')).toHaveTextContent('↑ 升序');

    expect(rankNames(container)).toEqual([
      '海克斯枪刃',
      '无尽之刃',
      '灭世者之帽',
      '鬼索的狂暴之刃',
      '无配方核心',
    ]);
    const rows = rankRows(container);
    expect(rows.slice(0, 3).map((el) => q(el, '.item-rank-no').textContent)).toEqual(['1', '2', '3']);
    rows.forEach((row, index) => {
      if (index < 3) {
        expect(row).toHaveClass('is-top');
        expect(row).not.toHaveClass('is-low-sample');
        expect(q(row, '.item-rank-no')).toHaveClass('is-top');
        expect(row.querySelector('.item-rank-low')).toBeNull();
      } else {
        // 不足 1000 场：不参与排名（无序号，标「低样本」，排在所有有排名条目之后）
        expect(row).not.toHaveClass('is-top');
        expect(row).toHaveClass('is-low-sample');
        expect(row.querySelector('.item-rank-no')).toBeNull();
        expect(row).not.toHaveAttribute('data-rank');
        expect(q(row, '.item-rank-low').textContent).toBe('低样本');
      }
    });
    expect(rows[4]).toHaveAttribute('aria-label', '无配方核心，低样本不参与排名，点击查看详情');
    expect(rows[3]).toHaveAttribute('aria-label', '鬼索的狂暴之刃，低样本不参与排名，点击查看详情');
    expect(rows[3]).toHaveAttribute(
      'title',
      '鬼索的狂暴之刃 · 低样本（不足 1000 场，不参与排名） · 点击查看详情',
    );
    expect(rows[0]).toHaveAttribute('title', '海克斯枪刃 · 点击查看详情');
    expect(rows[0]).toHaveAttribute('aria-label', '海克斯枪刃，排行第 1 名，点击查看详情');
    expect(rows[0]).toHaveAttribute('data-rank', '1');
    expect(qa(rows[0], '.item-rank-stat-label').map((el) => el.textContent)).toEqual([
      '平均名次',
      '前四率',
      '胜率',
      '场次',
    ]);
    expect(qa(rows[0], '.item-rank-stat strong').map((el) => el.textContent)).toEqual([
      '3.20',
      '60.00%',
      '15.00%',
      '1,500',
    ]);
    const champ = q(rows[0], '.item-rank-champ');
    expect(champ).toHaveAttribute('title', '热门适配英雄：烬 · 300 场');
    expect(q(champ, '.item-rank-champ-name').textContent).toBe('烬');
    const champImg = q(champ, '.item-rank-champ-icon');
    expect(champImg).toHaveClass('cost-4');
    expect(champImg).toHaveAttribute('src', 'https://img.test/jhin.png');
  });
});

describe('排行视图：分类切换 / 空分类 / 热门英雄回退 / 搜索', () => {
  it('切换分类与空分类提示；缺失英雄回退 characterId；搜索防抖过滤与清空', async () => {
    setupRank();
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByRole('tab', { name: /成装/ });

    fireEvent.click(screen.getByRole('tab', { name: /神器/ }));
    expect(screen.getByRole('tab', { name: /神器/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /成装/ })).toHaveAttribute('aria-selected', 'false');
    expect(rankNames(container)).toEqual(['收集者', '禁忌雕像']);
    expect(q(rankRows(container)[0], '.item-rank-no').textContent).toBe('1');
    expect(rankRows(container)[1].querySelector('.item-rank-no')).toBeNull();
    expect(q(rankRows(container)[1], '.item-rank-low').textContent).toBe('低样本');
    expect(rankRows(container)[1]).not.toHaveAttribute('data-rank');
    const firstChamp = q(rankRows(container)[0], '.item-rank-champ');
    expect(firstChamp).toHaveAttribute('title', '热门适配英雄：CH_Missing · 50 场');
    expect(q(firstChamp, '.item-rank-champ-name').textContent).toBe('CH_Missing');
    expect(q(firstChamp, '.item-rank-champ-icon')).toHaveClass('img-fallback');

    fireEvent.click(screen.getByRole('tab', { name: /纹章/ }));
    await screen.findByText('该分类暂无排行数据');
    expect(
      screen.getByText('op.gg 当前分类「纹章」暂无统计条目，可切换其它分类查看。'),
    ).toBeInTheDocument();
    const emptyBox = q(container, '#items-rank-section .state-box');
    expect(within(emptyBox).queryByRole('button')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /成装/ }));
    await waitFor(() => expect(rankRows(container)).toHaveLength(5));
    const input = screen.getByLabelText('搜索装备');
    fireEvent.change(input, { target: { value: '无尽' } });
    expect(rankRows(container)).toHaveLength(5);
    await waitFor(() => expect(rankNames(container)).toEqual(['无尽之刃']), { timeout: 1000 });
    expect(q(rankRows(container)[0], '.item-rank-no').textContent).toBe('1');
    expect(rankRows(container)[0]).toHaveClass('is-top');

    fireEvent.change(input, { target: { value: '不存在' } });
    await screen.findByText('没有匹配的排行装备', undefined, { timeout: 1000 });
    expect(
      screen.getByText('当前分类「成装」中没有名称包含「不存在」的装备。'),
    ).toBeInTheDocument();
    const emptyQueryBox = q(container, '#items-rank-section .state-box');
    fireEvent.click(within(emptyQueryBox).getByRole('button', { name: '清空搜索' }));
    expect(input).toHaveValue('');
    await waitFor(() => expect(rankNames(container)).toHaveLength(5));
  });
});

describe('排行视图：图鉴↔排行切换 / 刷新 / 错误与缓存', () => {
  it('切换视图滚动归零；切走前立即 flush 搜索；刷新行为对齐旧页面（图鉴刷 guide；排行刷 guide+stats）', async () => {
    const guide = setupRank();
    const { box, container } = renderItemsPage();
    await screen.findByText('合成速查');
    expect(itemsGuideMock).toHaveBeenCalledTimes(1);
    // 图鉴模式不预取排行统计（enabled=false）；切到排行模式才懒加载
    expect(itemStatsMock).not.toHaveBeenCalled();

    const input = screen.getByLabelText('搜索装备');
    fireEvent.change(input, { target: { value: '无尽' } });
    q(container, '.page-scroll').scrollTop = 120;
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByRole('tab', { name: /成装/ });
    expect(itemStatsMock).toHaveBeenCalledTimes(1);
    expect(itemStatsMock).toHaveBeenCalledWith({ region: 'global', tier: 'ALL' });
    expect(q(container, '.page-scroll').scrollTop).toBe(0);
    await waitFor(() => expect(rankNames(container)).toEqual(['无尽之刃']));
    expect(input).toHaveValue('无尽');

    q(container, '.page-scroll').scrollTop = 88;
    fireEvent.click(screen.getByRole('tab', { name: '图鉴' }));
    await screen.findByText('合成速查');
    expect(q(container, '.page-scroll').scrollTop).toBe(0);
    expect(qa(container, '.item-row')).toHaveLength(1);
    expect(q(container, '.item-row-name').textContent).toBe('无尽之刃');

    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(input).toHaveValue('');
    expect(qa(container, '.item-row')).toHaveLength(guide.guide.items.length);

    itemsGuideMock.mockClear();
    itemStatsMock.mockClear();
    itemDetailMock.mockClear();
    await act(async () => {
      await box.current!.refreshCurrent();
    });
    expect(itemsGuideMock).toHaveBeenCalledTimes(1);
    expect(itemStatsMock).toHaveBeenCalledTimes(0);
    expect(itemDetailMock).toHaveBeenCalledTimes(0);

    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByRole('tab', { name: /成装/ });
    itemsGuideMock.mockClear();
    itemStatsMock.mockClear();
    await act(async () => {
      await box.current!.refreshCurrent();
    });
    expect(itemsGuideMock).toHaveBeenCalledTimes(1);
    expect(itemStatsMock).toHaveBeenCalledTimes(1);
    expect(itemDetailMock).toHaveBeenCalledTimes(0);
    expect(q(container, '.items-rank-tabs')).not.toBeNull();
  });

  it('排行加载失败显示错误态与 toast，点击重试恢复', async () => {
    const guide = makeStandardGuide();
    const stats = makeRankStats();
    itemsGuideMock.mockResolvedValue(guide.response);
    itemStatsMock.mockRejectedValueOnce(new Error('排行炸了')).mockResolvedValueOnce(stats);
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    const { box, container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByText('加载装备排行失败');
    expect(screen.getAllByText(/排行炸了/).length).toBeGreaterThanOrEqual(2);
    expect(box.current?.status.error).toBe('排行炸了');
    expect(q(container, '.comps-overview')).toHaveAttribute('hidden');
    expect(itemStatsMock).toHaveBeenCalledTimes(1);

    fireEvent.click(within(q(container, '#items-rank-section')).getByRole('button', { name: '重试' }));
    await screen.findByRole('tab', { name: /成装/ });
    expect(itemStatsMock).toHaveBeenCalledTimes(2);
    expect(box.current?.status.error).toBeNull();
  });

  it('排行空数据展示空态与重试；离线缓存回退显示标签但不报错', async () => {
    itemsGuideMock.mockResolvedValue(makeStandardGuide().response);
    itemStatsMock.mockResolvedValue(makeStatsResponse([]));
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    const first = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByText('暂无装备排行数据');
    expect(screen.getByText('op.gg 未返回装备统计列表，可稍后点击重试。')).toBeInTheDocument();
    fireEvent.click(within(q(first.container, '#items-rank-section')).getByRole('button', { name: '重试' }));
    await flush();
    expect(itemStatsMock).toHaveBeenCalledTimes(2);
    first.unmount();

    dataCache.clearCache();
    itemsGuideMock.mockReset();
    itemStatsMock.mockReset();
    itemsGuideMock.mockResolvedValue(makeStandardGuide().response);
    const cachedStats = makeStatsResponse(
      [makeStat({ key: 'F_IE', name: '无尽之刃', category: 'core' })],
      { cache: { fromCache: true, cachedAt: '2026-12-17T08:05:00.000Z' } },
    );
    itemStatsMock.mockResolvedValue(cachedStats);
    const { box, container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByRole('tab', { name: /成装/ });
    expect(q(container, '.overview-line')).toHaveTextContent('离线缓存');
    expect(q(container, '.overview-line')).toHaveTextContent(
      formatDateTime('2026-12-17T08:05:00.000Z'),
    );
    expect(within(q(container, '.comps-overview')).getByText('当前为离线缓存回退')).toBeInTheDocument();
    expect(box.current?.status.cache?.fromCache).toBe(true);
    expect(box.current?.status.error).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('排行行点击进入详情；返回后保留排行视图 / 分类 / 搜索内容 / 滚动位置', async () => {
    const { stats } = setupRank();
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByRole('tab', { name: /成装/ });
    expect(itemStatsMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: /神器/ }));
    await waitFor(() => expect(rankNames(container)).toEqual(['收集者', '禁忌雕像']));
    const input = screen.getByLabelText('搜索装备');
    fireEvent.change(input, { target: { value: '收集' } });
    await waitFor(() => expect(rankNames(container)).toEqual(['收集者']), { timeout: 1000 });

    q(container, '.page-scroll').scrollTop = 50;
    fireEvent.click(screen.getByRole('button', { name: '收集者，排行第 1 名，点击查看详情' }));
    await screen.findByText('适配英雄排行（op.gg）');
    expect(screen.getByRole('heading', { level: 2, name: '收集者' })).toBeInTheDocument();
    expect(itemDetailMock).toHaveBeenCalledWith('F_Artifact', {
      region: 'global',
      tier: 'ALL',
    });
    expect(stats.items.length).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: '← 返回装备列表' }));
    await screen.findByRole('tab', { name: /成装/ });
    expect(screen.getByRole('tab', { name: /神器/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('搜索装备')).toHaveValue('收集');
    await waitFor(() => expect(rankNames(container)).toEqual(['收集者']));
    await waitFor(() => expect(q(container, '.page-scroll').scrollTop).toBe(50));
    expect(itemStatsMock).toHaveBeenCalledTimes(1);
  });
});
