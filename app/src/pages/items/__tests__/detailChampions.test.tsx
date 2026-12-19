import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemDetailResponse } from '../../../types';
import { itemDetail, itemStats, itemsGuide } from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { formatDateTime } from '../../../lib/format';
import { deferred, flush, q, qa, renderItemsPage } from './helpers';
import {
  makeChampion,
  makeDetailChampion,
  makeGuideResponse,
  makeItemDetailResponse,
  makeStandardGuide,
  makeStatsResponse,
  seedChampionCache,
} from './fixtures';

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

const DETAIL_PARAMS = { region: 'global', tier: 'ALL' };

function setupStandardDetail(itemDetailImpl?: () => Promise<ItemDetailResponse>) {
  const guide = makeStandardGuide();
  itemsGuideMock.mockResolvedValue(guide.response);
  itemStatsMock.mockResolvedValue(makeStatsResponse([]));
  if (itemDetailImpl) itemDetailMock.mockImplementation(itemDetailImpl);
  else itemDetailMock.mockResolvedValue(makeItemDetailResponse());
  return guide;
}

const SOURCE_AND_CACHE_AT = '2026-12-17T08:10:00.000Z';
const SOURCE_AND_CACHE_AT_2 = '2026-12-17T08:20:00.000Z';

function makeSummaryDetail(
  itemKey: string,
  overrides: Parameters<typeof makeItemDetailResponse>[1] = {},
): ItemDetailResponse {
  return makeItemDetailResponse(itemKey, {
    stats: {
      totalCount: 9407,
      winCount: 1626,
      top4Count: 5686,
      avgPlacement: 3.95,
      winRate: 0.1729,
      top4Rate: 0.6044,
    },
    meta: { version: '19.1c', region: 'global', tier: 'PLATINUM+', season: 19 },
    cache: { fromCache: false, cachedAt: SOURCE_AND_CACHE_AT },
    ...overrides,
  });
}

function makeJhinEntry() {
  return makeDetailChampion({
    key: 'DA_Jhin19',
    characterId: 'DA_Jhin19',
    name: '烬',
    imageUrl: 'https://img.test/detail-jhin.webp',
    totalCount: 1234,
    winCount: 200,
    top4Count: 700,
    avgPlacement: 3.8,
    winRate: 0.162,
    top4Rate: 0.567,
  });
}

beforeEach(() => {
  dataCache.clearCache();
  itemsGuideMock.mockReset();
  itemStatsMock.mockReset();
  itemDetailMock.mockReset();
});

describe('装备详情：头卡 / 描述清洗 / 配方跳转 / 散件关联成装', () => {
  it('成装详情展示类别、可合成、清洗后描述、配方散件可点进散件详情并列出由它合成的成装', async () => {
    setupStandardDetail();
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByText('无尽之刃'));
    await screen.findByRole('heading', { level: 2, name: '无尽之刃' });

    const tags = q(container, '.item-detail-tags');
    expect(within(tags).getByText('成装')).toBeInTheDocument();
    expect(within(tags).getByText('可合成')).toBeInTheDocument();
    expect(q(container, '.item-detail-desc').textContent).toBe('造成 （攻击力加成） 伤害，忽略此处');
    expect(q(container, '.item-recipe-section .section-meta').textContent).toBe('2 件散件');
    expect(qa(container, '.item-recipe-part')).toHaveLength(2);
    expect(screen.getAllByTitle('查看 大剑')).toHaveLength(2);
    expect(q(container, '.item-recipe-note').textContent).toBe(
      '由 2 件基础装备合成（点配方散件可查看其详情）。',
    );
    await waitFor(() => expect(itemDetailMock).toHaveBeenCalledWith('F_IE', DETAIL_PARAMS));

    fireEvent.click(screen.getAllByTitle('查看 大剑')[0]);
    await screen.findByRole('heading', { level: 2, name: '大剑' });
    const compTags = q(container, '.item-detail-tags');
    expect(within(compTags).getByText('基础装备')).toBeInTheDocument();
    expect(within(compTags).getByText('基础散件')).toBeInTheDocument();
    expect(q(container, '.item-recipe-section .section-meta').textContent).toBe('基础散件');
    expect(q(container, '.item-recipe-note').textContent).toBe(
      '基础散件：可与另一件基础散件合成成装。',
    );
    const related = q(container, '.item-related-section');
    expect(q(related, '.section-title').textContent).toBe('由它合成的成装');
    expect(q(related, '.section-meta').textContent).toBe('2 件');
    expect(qa(related, '.item-related-name').map((el) => el.textContent)).toEqual([
      '无尽之刃',
      '海克斯枪刃',
    ]);
    await waitFor(() =>
      expect(itemDetailMock.mock.calls.map((call) => call[0])).toEqual(['F_IE', 'C_Sword']),
    );

    fireEvent.click(screen.getByText('海克斯枪刃'));
    await screen.findByRole('heading', { level: 2, name: '海克斯枪刃' });
    expect(q(container, '.item-recipe-section .section-meta').textContent).toBe('2 件散件');
    expect(qa(container, '.item-recipe-part')).toHaveLength(2);
    expect(screen.getByTitle('查看 大剑')).toBeInTheDocument();
    expect(screen.getByTitle('查看 大棒')).toBeInTheDocument();
    expect(q(container, '.item-recipe-note').textContent).toBe(
      '由 2 件基础装备合成（点配方散件可查看其详情）。',
    );
    expect(container.querySelector('.item-related-section')).toBeNull();
    await waitFor(() => expect(itemDetailMock).toHaveBeenCalledWith('F_Gun', DETAIL_PARAMS));
  });

  it('不可合成 / 无配方装备的标签与说明；空描述显示暂无描述', async () => {
    setupStandardDetail();
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByText('禁忌雕像'));
    await screen.findByRole('heading', { level: 2, name: '禁忌雕像' });
    const tags1 = q(container, '.item-detail-tags');
    expect(within(tags1).getByText('神器')).toBeInTheDocument();
    expect(within(tags1).getByText('不可合成')).toBeInTheDocument();
    expect(q(container, '.item-recipe-section .section-meta').textContent).toBe('不可合成');
    expect(q(container, '.item-recipe-note').textContent).toBe('该装备不可合成（isUncraftable）。');
    expect(screen.getByText('暂无描述')).toBeInTheDocument();
    expect(container.querySelector('.item-related-section')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '← 返回装备列表' }));
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByText('无配方核心'));
    await screen.findByRole('heading', { level: 2, name: '无配方核心' });
    const tags2 = q(container, '.item-detail-tags');
    expect(within(tags2).getByText('成装')).toBeInTheDocument();
    expect(within(tags2).getByText('无配方')).toBeInTheDocument();
    expect(q(container, '.item-recipe-section .section-meta').textContent).toBe('无配方');
    expect(q(container, '.item-recipe-note').textContent).toBe('暂无配方数据。');
    expect(container.querySelector('.item-related-section')).toBeNull();
  });
});

describe('装备详情：适配英雄排行（op.gg 装备详情）', () => {
  it('loading → 成功：统计摘要 / 前 10 + 展开更多 / 英雄优先用条目自带 name+imageUrl / 来源与缓存提示；不改状态栏', async () => {
    seedChampionCache([
      makeChampion({
        key: 'DA_Jhin19',
        name: '缓存烬',
        cost: 4,
        imageUrl: 'https://img.test/cache-jhin.png',
        unlock: ['解锁条件A'],
      }),
    ]);
    const pending = deferred<ItemDetailResponse>();
    const guide = setupStandardDetail();
    itemDetailMock.mockReset();
    itemDetailMock.mockReturnValueOnce(pending.promise);

    const { box, container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByTitle('查看 大剑 详情'));
    await screen.findByRole('heading', { level: 2, name: '大剑' });

    expect(screen.getByText('正在加载适配英雄数据…')).toBeInTheDocument();
    expect(screen.getByText('加载中…')).toBeInTheDocument();
    const section = q(container, '#item-mcp-section');
    expect(q(section, '.section-title').textContent).toBe('适配英雄排行（op.gg）');
    expect(section.querySelector('.item-mcp-cache')).toBeNull();
    expect(section.querySelector('.item-detail-summary')).toBeNull();
    expect(q(section, '.item-mcp-source')).toHaveTextContent(
      '数据来源：op.gg 装备详情 · meta-trends/item/C_Sword',
    );
    expect(q(section, '.item-mcp-source')).not.toHaveTextContent('tft_list_champions_for_item');
    expect(itemDetailMock).toHaveBeenCalledWith('C_Sword', DETAIL_PARAMS);
    expect(box.current?.status.cache).toEqual(guide.response.cache);
    expect(box.current?.status.meta).toEqual(guide.response.meta);

    const champions = [makeJhinEntry()];
    champions.push(
      makeDetailChampion({
        key: 'CH_Unknown',
        characterId: 'CH_Unknown',
        totalCount: 50,
        winRate: 0.02,
        top4Rate: 0.1,
        avgPlacement: 5.1,
      }),
    );
    for (let i = 2; i < 12; i += 1) {
      champions.push(
        makeDetailChampion({
          key: `CH_Extra${i}`,
          characterId: `CH_Extra${i}`,
          name: `英雄${i}`,
          totalCount: 40 - i,
        }),
      );
    }
    const response = makeSummaryDetail('C_Sword', { champions });
    await act(async () => {
      pending.resolve(response);
      await pending.promise;
    });
    await screen.findByText('烬');

    // 标题与统计摘要（StatsGrid 4 格 + meta/缓存行）
    expect(screen.getByText('12 名英雄')).toBeInTheDocument();
    const tiles = qa(container, '.item-detail-summary .item-detail-stats .stat-tile');
    expect(tiles).toHaveLength(4);
    expect(tiles.map((t) => q(t, '.stat-label').textContent)).toEqual([
      '场次',
      '吃鸡率',
      '前四率',
      '平均名次',
    ]);
    expect(tiles.map((t) => q(t, '.stat-value').textContent)).toEqual([
      '9,407',
      '17.29%',
      '60.44%',
      '3.95',
    ]);
    expect(tiles[0]).toHaveAttribute('title', '样本对局数（totalCount）');
    expect(tiles[3]).toHaveAttribute('title', '平均名次（avgPlacement，越低越好）');
    const summaryMeta = q(container, '.item-detail-summary-meta');
    expect(summaryMeta).toHaveTextContent('版本 19.1c');
    expect(summaryMeta).toHaveTextContent('段位 铂金+');
    expect(summaryMeta).toHaveTextContent('区域 全球');
    expect(summaryMeta).toHaveTextContent('更新于 ' + formatDateTime(SOURCE_AND_CACHE_AT));
    expect(summaryMeta).not.toHaveTextContent('PLATINUM+');

    // 初始只展示前 10 名，可展开全部 12 名
    expect(qa(container, '.item-mcp-row')).toHaveLength(10);
    let rows = qa(container, '.item-mcp-row');
    expect(q(rows[0], '.item-mcp-rank').textContent).toBe('1');
    expect(q(rows[0], '.item-mcp-rank')).toHaveAttribute('title', '按场次排行第 1 名');
    const name0 = q(rows[0], '.item-mcp-name');
    // 名称优先使用装备详情条目的 name（而非缓存名「缓存烬」），解锁/费用色仍来自缓存英雄
    expect(name0.textContent).toBe('烬');
    expect(name0).toHaveAttribute('title', '烬（DA_Jhin19） · 解锁：解锁条件A');
    expect(q(rows[0], '.item-mcp-count').textContent).toBe('1,234 场');
    expect(qa(rows[0], '.item-mcp-stat-value').map((el) => el.textContent)).toEqual([
      '16.20%',
      '56.70%',
      '3.80',
    ]);
    const avatar0 = q(rows[0], '.item-mcp-avatar');
    expect(avatar0).toHaveClass('cost-4');
    expect(avatar0).toHaveAttribute('src', 'https://img.test/detail-jhin.webp');
    expect(q(rows[0], '.item-mcp-avatar-wrap')).toHaveAttribute('title', '烬 · 解锁：解锁条件A');
    expect(within(rows[0]).getByText('解')).toBeInTheDocument();
    expect(rows[0].querySelector('img')?.getAttribute('alt')).toBe('烬');

    // 无 name / imageUrl 且缓存未命中：回退 characterId 与占位头像
    expect(q(rows[1], '.item-mcp-name').textContent).toBe('CH_Unknown');
    expect(q(rows[1], '.item-mcp-avatar')).toHaveClass('img-fallback');
    expect(within(rows[1]).queryByText('解')).toBeNull();
    expect(q(rows[1], '.item-mcp-count').textContent).toBe('50 场');
    expect(qa(rows[1], '.item-mcp-stat-value').map((el) => el.textContent)).toEqual([
      '2.00%',
      '10.00%',
      '5.10',
    ]);

    fireEvent.click(within(section).getByRole('button', { name: '展开更多（共 12 名）' }));
    rows = qa(container, '.item-mcp-row');
    expect(rows).toHaveLength(12);
    expect(q(rows[11], '.item-mcp-rank').textContent).toBe('12');
    fireEvent.click(within(section).getByRole('button', { name: '收起' }));
    expect(qa(container, '.item-mcp-row')).toHaveLength(10);

    const cacheSpan = q(container, '.item-mcp-source .item-mcp-cache');
    expect(cacheSpan).not.toHaveClass('is-warn');
    expect(cacheSpan.textContent).toContain('更新于 ' + formatDateTime(SOURCE_AND_CACHE_AT));
    expect(q(container, '.item-mcp-source')).toHaveTextContent(
      '数据来源：op.gg 装备详情 · meta-trends/item/C_Sword',
    );
    expect(screen.queryByText(/tft_list_champions_for_item/)).toBeNull();
    expect(box.current?.status.cache).toEqual(guide.response.cache);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('空数组成功态显示暂无数据 + 统计摘要 + 离线缓存提示；重试后恢复并优先 cache.cachedAt', async () => {
    setupStandardDetail();
    itemDetailMock.mockReset();
    itemDetailMock
      .mockResolvedValueOnce(
        makeSummaryDetail('C_Sword', {
          champions: [],
          cache: { fromCache: true, cachedAt: SOURCE_AND_CACHE_AT },
        }),
      )
      .mockResolvedValueOnce(
        makeSummaryDetail('C_Sword', {
          champions: [makeJhinEntry()],
          cache: { fromCache: false, cachedAt: SOURCE_AND_CACHE_AT_2 },
        }),
      );

    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByTitle('查看 大剑 详情'));
    await screen.findByText('暂无该装备的适配英雄数据');

    expect(screen.getByText('暂无数据')).toBeInTheDocument();
    const emptyBox = q(container, '.item-mcp-empty');
    expect(emptyBox).toHaveTextContent(
      'op.gg 装备详情未返回该装备的适配英雄统计，可稍后重试或换一件装备查看。',
    );
    // 即使 champions 为空，统计摘要仍展示
    expect(qa(container, '.item-detail-summary .item-detail-stats .stat-tile')).toHaveLength(4);
    expect(q(container, '.item-detail-summary-meta')).toHaveTextContent(
      '缓存于 ' + formatDateTime(SOURCE_AND_CACHE_AT),
    );
    let cacheSpan = q(container, '.item-mcp-source .item-mcp-cache');
    expect(cacheSpan).toHaveClass('is-warn');
    expect(cacheSpan.textContent).toContain(
      '离线缓存 · 缓存于 ' + formatDateTime(SOURCE_AND_CACHE_AT),
    );
    expect(q(container, '.item-mcp-source')).toHaveTextContent(
      '数据来源：op.gg 装备详情 · meta-trends/item/C_Sword',
    );
    expect(container.querySelector('.item-mcp-error')).toBeNull();

    fireEvent.click(within(emptyBox).getByRole('button', { name: '重试' }));
    await screen.findByText('烬');
    expect(screen.getByText('1 名英雄')).toBeInTheDocument();
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
    expect(itemDetailMock).toHaveBeenLastCalledWith('C_Sword', DETAIL_PARAMS);
    cacheSpan = q(container, '.item-mcp-source .item-mcp-cache');
    expect(cacheSpan).not.toHaveClass('is-warn');
    expect(cacheSpan.textContent).toContain('更新于 ' + formatDateTime(SOURCE_AND_CACHE_AT_2));
    expect(cacheSpan.textContent).not.toContain(formatDateTime(SOURCE_AND_CACHE_AT));
    const summaryMeta = q(container, '.item-detail-summary-meta');
    expect(summaryMeta).toHaveTextContent('更新于 ' + formatDateTime(SOURCE_AND_CACHE_AT_2));
    expect(summaryMeta).not.toHaveTextContent(formatDateTime(SOURCE_AND_CACHE_AT));
  });

  it('请求失败显示内联错误态 + toast（加载装备详情失败前缀）；点击重试成功恢复', async () => {
    setupStandardDetail();
    itemDetailMock.mockReset();
    itemDetailMock.mockRejectedValueOnce(new Error('详情挂了')).mockResolvedValueOnce(
      makeSummaryDetail('C_Sword', { champions: [makeJhinEntry()] }),
    );

    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByTitle('查看 大剑 详情'));
    await screen.findByText('加载适配英雄失败');

    expect(screen.getByText('加载失败')).toBeInTheDocument();
    expect(screen.getByText('加载装备详情失败：详情挂了')).toBeInTheDocument();
    expect(screen.getAllByText(/详情挂了/).length).toBeGreaterThanOrEqual(2);
    const errorBox = q(container, '.item-mcp-error');
    expect(errorBox).toHaveTextContent('详情挂了');
    expect(container.querySelector('.item-mcp-source .item-mcp-cache')).toBeNull();
    expect(container.querySelector('.item-detail-summary')).toBeNull();
    expect(within(errorBox).getByRole('button', { name: '重试' })).toBeInTheDocument();

    fireEvent.click(within(errorBox).getByRole('button', { name: '重试' }));
    await screen.findByText('烬');
    expect(screen.getByText('1 名英雄')).toBeInTheDocument();
    expect(container.querySelector('.item-mcp-error')).toBeNull();
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
    expect(itemDetailMock).toHaveBeenLastCalledWith('C_Sword', DETAIL_PARAMS);
  });

  it('切换详情时丢弃旧请求（含旧请求失败）结果，不覆盖新详情', async () => {
    const first = deferred<ItemDetailResponse>();
    const second = deferred<ItemDetailResponse>();
    setupStandardDetail();
    itemDetailMock.mockReset();
    itemDetailMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByText('海克斯枪刃'));
    await screen.findByRole('heading', { level: 2, name: '海克斯枪刃' });
    expect(screen.getByText('正在加载适配英雄数据…')).toBeInTheDocument();
    expect(itemDetailMock).toHaveBeenCalledWith('F_Gun', DETAIL_PARAMS);

    fireEvent.click(screen.getByTitle('查看 大棒'));
    await screen.findByRole('heading', { level: 2, name: '大棒' });
    expect(itemDetailMock).toHaveBeenCalledWith('C_Rod', DETAIL_PARAMS);
    expect(screen.getByText('正在加载适配英雄数据…')).toBeInTheDocument();

    await act(async () => {
      second.resolve(
        makeSummaryDetail('C_Rod', {
          champions: [
            makeDetailChampion({
              key: 'DA_Ahri19',
              characterId: 'DA_Ahri19',
              name: '阿狸',
              imageUrl: 'https://img.test/ahri.webp',
            }),
          ],
        }),
      );
      await second.promise;
    });
    await screen.findByText('阿狸');
    expect(screen.getByText('1 名英雄')).toBeInTheDocument();

    await act(async () => {
      first.reject(new Error('旧请求失败'));
      await first.promise.catch(() => undefined);
    });
    await flush();
    expect(screen.queryByText(/旧请求失败/)).toBeNull();
    expect(screen.queryByText('烬')).toBeNull();
    expect(screen.getByText('阿狸')).toBeInTheDocument();
    expect(container.querySelector('.item-mcp-error')).toBeNull();
  });
});

describe('装备详情：刷新 / 未找到装备 / 错误重试', () => {
  it('详情刷新同时重拉图鉴与当前装备详情；图鉴刷新后装备消失显示未找到装备并可返回列表', async () => {
    const guide = setupStandardDetail();
    const { box, container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByTitle('查看 大剑 详情'));
    await screen.findByRole('heading', { level: 2, name: '大剑' });
    await waitFor(() => expect(itemDetailMock).toHaveBeenCalledTimes(1));
    expect(itemDetailMock).toHaveBeenCalledWith('C_Sword', DETAIL_PARAMS);

    const withoutSword = makeGuideResponse({
      items: guide.items.filter((it) => it.key !== 'C_Sword'),
      components: guide.components.filter((it) => it.key !== 'C_Sword'),
    });
    itemsGuideMock.mockResolvedValueOnce(withoutSword);
    await act(async () => {
      await box.current!.refreshCurrent();
    });
    await screen.findByText('未找到该装备');
    expect(
      screen.getByText('该装备可能已不在当前图鉴数据中，请返回列表重新选择。'),
    ).toBeInTheDocument();
    expect(itemsGuideMock).toHaveBeenCalledTimes(2);
    expect(itemDetailMock).toHaveBeenCalledTimes(2);

    fireEvent.click(within(q(container, '.state-box')).getByRole('button', { name: '返回装备列表' }));
    await screen.findByText('合成速查');
    expect(container.querySelector('.item-detail')).toBeNull();
  });

  it('详情视图图鉴刷新失败显示错误态 + 旧前缀 toast，重试恢复详情', async () => {
    const guide = setupStandardDetail();
    const { box } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(screen.getByTitle('查看 大剑 详情'));
    await screen.findByRole('heading', { level: 2, name: '大剑' });

    itemsGuideMock.mockRejectedValueOnce(new Error('图鉴刷新失败')).mockResolvedValueOnce(guide.response);
    await act(async () => {
      await box.current!.refreshCurrent();
    });
    await screen.findByText('加载装备图鉴失败');
    expect(screen.getAllByText(/图鉴刷新失败/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('加载装备图鉴失败：图鉴刷新失败')).toBeInTheDocument();
    expect(box.current?.status.error).toBe('图鉴刷新失败');
    expect(box.current?.status.loading).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await screen.findByRole('heading', { level: 2, name: '大剑' });
    expect(box.current?.status.error).toBeNull();
  });
});
