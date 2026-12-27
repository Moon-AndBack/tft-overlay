import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { CompsMeta, CompsResponse } from '../../../types';
import { formatDateTime } from '../../../lib/format';
import { dataCache } from '../../../lib/dataCache';
import { chooseOption, selectOptions, selectTrigger, selectValue } from '../../../test/select';
import {
  CACHE_FALLBACK,
  CACHE_LIVE,
  META,
  deferred,
  flush,
  makeComp,
  makeCompsResponse,
  makeSampleComps,
  parseAttr,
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

describe('CompsPage 列表：工具栏与结构', () => {
  it('四下拉无可见 label、aria-label/默认值/选项正确；固定头部 + 唯一 page-scroll；首载 loading 骨架', async () => {
    const pending = deferred<CompsResponse>();
    compsMock.mockReturnValueOnce(pending.promise);
    const { container } = renderComps();

    expect(screen.getByText('正在加载阵容数据…')).toBeInTheDocument();
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(3);
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');
    const loadingStatus = readStatus(screen.getByTestId('shell-probe'));
    expect(loadingStatus.loading).toBe(true);
    expect(loadingStatus.error).toBeNull();
    expect(loadingStatus.cache).toBeNull();
    expect(loadingStatus.meta).toBeNull();

    await act(async () => {
      pending.resolve(makeCompsResponse(makeSampleComps()));
      await Promise.resolve();
    });
    await flush();

    const page = container.querySelector('.page.comps-page');
    expect(page).not.toBeNull();
    expect(page).not.toHaveClass('detail-page');
    expect(container.querySelectorAll('.page-scroll')).toHaveLength(1);

    const toolbar = container.querySelector('.comps-toolbar');
    expect(toolbar).not.toBeNull();
    expect(toolbar?.parentElement).toBe(page);
    expect(toolbar?.querySelectorAll('.filter-field label')).toHaveLength(0);
    expect(screen.queryByText('段位')).toBeNull();
    expect(toolbar?.querySelector('.filter-bar')).not.toBeNull();
    expect(toolbar?.querySelectorAll('.filter-bar .filter-field .select')).toHaveLength(4);

    const search = screen.getByRole('searchbox', { name: '搜索阵容' });
    expect(search).toHaveAttribute('id', 'comps-search');
    expect(search).toHaveAttribute('placeholder', '搜索阵容名、英雄或羁绊…');
    expect(search).toHaveValue('');
    expect(toolbar?.contains(search)).toBe(true);
    expect(within(container).queryByRole('button', { name: '清空搜索' })).toBeNull();
    expect(toolbar?.querySelector('.comps-overview')).not.toBeNull();

    const scroll = container.querySelector('.page-scroll');
    expect(scroll?.previousElementSibling).toBe(toolbar);
    expect(scroll?.querySelector('.comps-content')).not.toBeNull();

    const tier = selectTrigger('段位');
    expect(tier).toHaveClass('select', 'select-trigger');
    expect(tier).toHaveAttribute('title', '段位');
    expect(selectValue('段位')).toBe('EMERALD+');
    expect(tier.closest('.filter-field')).not.toBeNull();
    expect(selectOptions('段位').map((o) => [o.value, o.label])).toEqual([
      ['ALL', '全部段位'], ['CHALLENGER', '王者'], ['GRANDMASTER+', '宗师+'], ['GRANDMASTER', '宗师'],
      ['MASTER+', '大师+'], ['MASTER', '大师'], ['DIAMOND+', '钻石+'], ['DIAMOND', '钻石'],
      ['EMERALD+', '翡翠+'], ['EMERALD', '翡翠'],
    ]);

    const win = selectTrigger('时间窗');
    expect(win).toHaveAttribute('title', '时间窗');
    expect(selectValue('时间窗')).toBe('72');
    expect(selectOptions('时间窗').map((o) => [o.value, o.label])).toEqual([
      ['24', '近 1 天'],
      ['48', '近 2 天'],
      ['72', '近 3 天'],
    ]);

    const region = selectTrigger('区域');
    expect(region).toHaveAttribute('title', '区域');
    expect(selectValue('区域')).toBe('global');
    expect(selectOptions('区域').map((o) => [o.value, o.label])).toEqual([
      ['global', '全球'],
      ['kr', '韩服'],
      ['na', '美服'],
      ['euw', '欧服'],
      ['jp', '日服'],
      ['tw', '台服'],
    ]);

    const patch = selectTrigger('补丁版本');
    expect(patch).toHaveAttribute('title', '补丁版本');
    expect(selectValue('补丁版本')).toBe('');
    expect(selectOptions('补丁版本').map((o) => [o.value, o.label])).toEqual([
      ['', '最新补丁'],
    ]);

    const liveStatus = readStatus(screen.getByTestId('shell-probe'));
    expect(liveStatus).toEqual({
      loading: false,
      error: null,
      cache: CACHE_LIVE,
      meta: META,
      local: false,
      label: '',
    });
  });
});

describe('CompsPage 列表：筛选切换', () => {
  it('切换段位：setFilters 写入 live filters 并强制重拉；切回已缓存筛选仍强制刷新', async () => {
    const initial = makeCompsResponse(makeSampleComps());
    const masterResp = makeCompsResponse([makeComp({ id: 'm1', name: '大师阵', tier: 'A' })]);
    compsMock
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(masterResp)
      .mockResolvedValueOnce(initial)
      .mockResolvedValue(initial);
    renderComps();
    await flush();
    expect(compsMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenNthCalledWith(1, { region: 'global', tier: 'EMERALD+', window: '72' });

    chooseOption('段位', '大师');
    expect(parseAttr(screen.getByTestId('filters-probe'), 'data-filters')).toEqual({
      region: 'global',
      tier: 'MASTER',
      window: '72',
    });
    await flush();
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenNthCalledWith(2, { region: 'global', tier: 'MASTER', window: '72' });
    expect(selectValue('段位')).toBe('MASTER');
    expect(screen.getByRole('button', { name: '大师阵，点击查看详情' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeNull();

    // 切回 EMERALD+：该 key 在 dataCache 中已有响应，仍须强制重拉（旧 handleChange → loadComps force）
    chooseOption('段位', '翡翠+');
    await flush();
    expect(compsMock).toHaveBeenCalledTimes(3);
    expect(compsMock).toHaveBeenNthCalledWith(3, { region: 'global', tier: 'EMERALD+', window: '72' });
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();

    // 新段位取值：ALL（全部段位）与 X+（如 GRANDMASTER+ 宗师+）直接作为 tier 透传后端
    chooseOption('段位', '宗师+');
    await flush();
    expect(compsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'GRANDMASTER+', window: '72' });
    chooseOption('段位', '全部段位');
    await flush();
    expect(compsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'ALL', window: '72' });
  });

  it('时间窗与区域切换传入正确字段，区域选项完整', async () => {
    compsMock.mockResolvedValue(makeCompsResponse(makeSampleComps()));
    renderComps();
    await flush();

    chooseOption('时间窗', '近 1 天');
    await flush();
    expect(compsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'EMERALD+', window: '24' });

    chooseOption('区域', '韩服');
    await flush();
    expect(compsMock).toHaveBeenLastCalledWith({ region: 'kr', tier: 'EMERALD+', window: '24' });
    expect(parseAttr(screen.getByTestId('filters-probe'), 'data-filters')).toEqual({
      region: 'kr',
      tier: 'EMERALD+',
      window: '24',
    });
  });
});

describe('CompsPage 列表：分组、概览与搜索', () => {
  it('Tier 分组 S→A→未分级、CompCard 网格、摘要与 overview（含新补丁/离线缓存标签）', async () => {
    const meta: CompsMeta = { ...META, newPatchAnalyzing: true };
    compsMock.mockResolvedValueOnce(makeCompsResponse(makeSampleComps(), meta, CACHE_FALLBACK));
    const { container } = renderComps();
    await flush();

    expect(container.querySelector('.list-summary')).toHaveTextContent('共 3 个阵容 · 按 Tier 分组');
    const groups = Array.from(container.querySelectorAll('.tier-group'));
    expect(groups.map((g) => g.getAttribute('data-tier'))).toEqual(['S', 'A', 'none']);
    const heads = groups.map((g) => g.querySelector('.tier-group-head') as HTMLElement);
    expect(heads[0]).toHaveClass('tier-group-head', 'tier-s');
    expect(heads[0].querySelector('.tier-badge')).toHaveClass('tier-badge', 'tier-s');
    expect(heads[0].querySelector('.tier-badge')).toHaveTextContent('S');
    expect(heads[0].querySelector('.tier-group-title')).toHaveTextContent('S 级阵容');
    expect(heads[0].querySelector('.tier-group-count')).toHaveTextContent('1 个');
    expect(heads[1]).toHaveClass('tier-a');
    expect(heads[2]).toHaveClass('tier-none');
    expect(heads[2].querySelector('.tier-badge')).toHaveTextContent('–');
    expect(heads[2].querySelector('.tier-group-title')).toHaveTextContent('未分级阵容');
    expect(groups[0].querySelectorAll('.tier-group-list .comp-card')).toHaveLength(1);

    const card = screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' });
    expect(card).toHaveClass('comp-card', 'tier-edge-S');
    expect(within(card).getByRole('heading', { level: 3, name: '法师阿狸阵' })).toHaveClass('comp-name');
    expect(card.querySelector('.tag-rank')).toBeNull();
    expect(card.querySelector('.stat-grid-card')).not.toBeNull();
    expect(card.querySelector('.unit-strip-count')).toHaveTextContent('1 个英雄');
    expect(card.querySelector('.comp-card-traits')).toHaveTextContent('法师');
    expect(within(card).getByRole('button', { name: '收藏' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: '+ 对比' })).toBeInTheDocument();

    const overview = container.querySelector('.comps-overview') as HTMLElement;
    expect(overview).not.toHaveAttribute('hidden');
    expect(overview.querySelector('.overview-line strong')).toHaveTextContent('12,345');
    expect(overview.textContent).toContain('样本对局');
    const timeSpan = overview.querySelector('.overview-line span[title]');
    expect(timeSpan).toHaveAttribute('title', meta.updatedAt ?? '');
    expect(timeSpan).toHaveTextContent(formatDateTime(meta.updatedAt));
    expect(overview.textContent).toContain('数据版本 set19-v48');
    expect(overview.querySelector('.overview-line .muted')).toHaveTextContent('数据版本 set19-v48');
    const badges = Array.from(overview.querySelectorAll('.overview-badges .tag-warn')).map(
      (el) => el.textContent,
    );
    expect(badges).toEqual(['新补丁分析中', '当前为离线缓存回退']);

    const status = readStatus(screen.getByTestId('shell-probe'));
    expect(status.loading).toBe(false);
    expect(status.cache).toEqual(CACHE_FALLBACK);
    expect(status.meta).toEqual(meta);
  });

  it('搜索：140ms 防抖过滤（名称/英雄/羁绊），摘要与分组更新；无结果空态可清空并聚焦；清除按钮立即取消', async () => {
    compsMock.mockResolvedValue(makeCompsResponse(makeSampleComps()));
    const { container } = renderComps();
    await flush();
    const search = screen.getByRole('searchbox', { name: '搜索阵容' });
    const toolbar = container.querySelector('.comps-toolbar') as HTMLElement;

    fireEvent.change(search, { target: { value: '阿狸' } });
    // 防抖未到：列表尚未过滤
    expect(screen.getByRole('button', { name: '战士盖伦阵，点击查看详情' })).toBeInTheDocument();
    await waitFor(
      () => {
        expect(screen.queryByRole('button', { name: '战士盖伦阵，点击查看详情' })).toBeNull();
      },
      { timeout: 1500 },
    );
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
    expect(container.querySelector('.list-summary')).toHaveTextContent(
      '筛选出 1 / 3 个阵容 · 关键词「阿狸」',
    );
    expect(container.querySelectorAll('.tier-group')).toHaveLength(1);
    expect(within(toolbar).getByRole('button', { name: '清空搜索' })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: '法师' } });
    await waitFor(
      () => {
        expect(container.querySelector('.list-summary')).toHaveTextContent(
          '筛选出 1 / 3 个阵容 · 关键词「法师」',
        );
      },
      { timeout: 1500 },
    );

    fireEvent.change(search, { target: { value: '不存在' } });
    await waitFor(
      () => {
        expect(screen.getByText('没有匹配的阵容')).toBeInTheDocument();
      },
      { timeout: 1500 },
    );
    expect(screen.getByText('没有找到与「不存在」相关的阵容、英雄或羁绊。')).toBeInTheDocument();
    expect(container.querySelector('.tier-group')).toBeNull();

    const emptyBox = container.querySelector('.comps-content .state-box') as HTMLElement;
    fireEvent.click(within(emptyBox).getByRole('button', { name: '清空搜索' }));
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: '搜索阵容' })).toHaveValue('');
    expect(screen.getByRole('searchbox', { name: '搜索阵容' })).toHaveFocus();
    expect(container.querySelector('.list-summary')).toHaveTextContent('共 3 个阵容 · 按 Tier 分组');

    // SearchBox ×：立即清空并取消尚未触发的防抖
    fireEvent.change(search, { target: { value: '盖伦' } });
    expect(within(toolbar).getByRole('button', { name: '清空搜索' })).toBeInTheDocument();
    fireEvent.click(within(toolbar).getByRole('button', { name: '清空搜索' }));
    expect(search).toHaveValue('');
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
    expect(container.querySelector('.list-summary')).toHaveTextContent('共 3 个阵容 · 按 Tier 分组');
  });
});

describe('CompsPage 列表：loading / error / empty 三态', () => {
  it('加载失败：错误态 + 自动 toast（前缀对齐）+ 状态上报；重试成功后渲染列表', async () => {
    compsMock
      .mockRejectedValueOnce(new Error('网络错误'))
      .mockResolvedValueOnce(makeCompsResponse(makeSampleComps()));
    const { container } = renderComps();
    await flush();

    const errBox = container.querySelector('.state-box.state-error') as HTMLElement;
    expect(errBox).not.toBeNull();
    expect(errBox).toHaveTextContent('加载阵容失败');
    expect(errBox).toHaveTextContent('网络错误');
    expect(screen.getByText('加载阵容失败：网络错误')).toHaveClass('toast-error');
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');
    const errStatus = readStatus(screen.getByTestId('shell-probe'));
    expect(errStatus.loading).toBe(false);
    expect(errStatus.error).toBe('网络错误');
    expect(errStatus.cache).toBeNull();
    expect(errStatus.meta).toBeNull();

    fireEvent.click(within(errBox).getByRole('button', { name: '重试' }));
    await flush();
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
    const liveStatus = readStatus(screen.getByTestId('shell-probe'));
    expect(liveStatus.loading).toBe(false);
    expect(liveStatus.error).toBeNull();
    expect(liveStatus.cache).toEqual(CACHE_LIVE);
  });

  it('空数据：暂无阵容数据 + 重新加载（force 重新请求）', async () => {
    compsMock
      .mockResolvedValueOnce(makeCompsResponse([]))
      .mockResolvedValueOnce(makeCompsResponse(makeSampleComps()));
    const { container } = renderComps();
    await flush();

    const emptyBox = container.querySelector('.state-box.state-empty') as HTMLElement;
    expect(emptyBox).toHaveTextContent('暂无阵容数据');
    expect(emptyBox).toHaveTextContent('当前筛选条件下 op.gg 未返回阵容，试试切换段位、时间窗、区域或补丁版本。');
    fireEvent.click(within(emptyBox).getByRole('button', { name: '重新加载' }));
    await flush();
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
  });
});

describe('CompsPage 列表：收藏与对比篮', () => {
  it('收藏：点击星标 toast「已收藏阵容」/「已取消收藏」，不打开详情；失败提示', async () => {
    const comps = makeSampleComps();
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    saveMock.mockResolvedValueOnce({ favorites: [{ comp: comps[0], savedAt: '2026-12-17T08:00:00Z' }] });
    removeMock.mockResolvedValueOnce({ favorites: [] });
    renderComps();
    await flush();

    const card = screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' });
    const favBtn = within(card).getByRole('button', { name: '收藏' });
    expect(favBtn).toHaveTextContent('☆');
    expect(favBtn).toHaveAttribute('aria-pressed', 'false');
    expect(favBtn).toHaveAttribute('title', '收藏阵容');

    fireEvent.click(favBtn);
    await flush();
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('已收藏阵容')).toHaveClass('toast-success');
    expect(screen.getByRole('searchbox', { name: '搜索阵容' })).toBeInTheDocument();
    const activeFav = within(card).getByRole('button', { name: '取消收藏' });
    expect(activeFav).toHaveTextContent('★');
    expect(activeFav).toHaveAttribute('aria-pressed', 'true');
    expect(activeFav).toHaveAttribute('title', '取消收藏');

    fireEvent.click(activeFav);
    await flush();
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('已取消收藏')).toHaveClass('toast-info');
    expect(within(card).getByRole('button', { name: '收藏' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('收藏失败：toast「收藏操作失败：…」且保持未收藏', async () => {
    compsMock.mockResolvedValue(makeCompsResponse(makeSampleComps()));
    saveMock.mockRejectedValueOnce(new Error('写盘失败'));
    renderComps();
    await flush();
    const card = screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' });
    fireEvent.click(within(card).getByRole('button', { name: '收藏' }));
    await flush();
    expect(screen.getByText('收藏操作失败：写盘失败')).toHaveClass('toast-error');
    expect(within(card).getByRole('button', { name: '收藏' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('对比篮：加入/移出同步卡片与 CompareBar、body.has-compare-bar；清空与去对比导航', async () => {
    compsMock.mockResolvedValue(makeCompsResponse(makeSampleComps()));
    renderComps();
    await flush();

    const bar = document.querySelector('.compare-bar') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar).toHaveAttribute('role', 'region');
    expect(bar).toHaveAttribute('aria-label', '对比篮');
    expect(bar).toHaveAttribute('hidden');
    expect(document.body).not.toHaveClass('has-compare-bar');
    const cardS = screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' });
    const cardA = screen.getByRole('button', { name: '战士盖伦阵，点击查看详情' });

    fireEvent.click(within(cardS).getByRole('button', { name: '+ 对比' }));
    expect(within(cardS).getByRole('button', { name: '✓ 已选' })).toHaveAttribute('aria-pressed', 'true');
    expect(bar).not.toHaveAttribute('hidden');
    expect(bar).toHaveTextContent('对比篮已选 1 / 3');
    expect(document.body).toHaveClass('has-compare-bar');
    expect(screen.getByRole('searchbox', { name: '搜索阵容' })).toBeInTheDocument();

    fireEvent.click(within(cardS).getByRole('button', { name: '✓ 已选' }));
    expect(within(cardS).getByRole('button', { name: '+ 对比' })).toHaveAttribute('aria-pressed', 'false');
    expect(bar).toHaveAttribute('hidden');
    expect(document.body).not.toHaveClass('has-compare-bar');

    fireEvent.click(within(cardS).getByRole('button', { name: '+ 对比' }));
    fireEvent.click(within(cardA).getByRole('button', { name: '+ 对比' }));
    expect(bar).toHaveTextContent('对比篮已选 2 / 3');

    fireEvent.click(within(bar).getByRole('button', { name: '清空' }));
    expect(bar).toHaveAttribute('hidden');
    expect(document.body).not.toHaveClass('has-compare-bar');
    expect(within(cardS).getByRole('button', { name: '+ 对比' })).toBeInTheDocument();
    expect(within(cardA).getByRole('button', { name: '+ 对比' })).toBeInTheDocument();

    fireEvent.click(within(cardS).getByRole('button', { name: '+ 对比' }));
    fireEvent.click(within(bar).getByRole('button', { name: '去对比 →' }));
    const probe = screen.getByTestId('shell-probe');
    expect(probe).toHaveAttribute('data-page', 'favorites');
    expect(parseAttr(probe, 'data-params')).toEqual({ view: 'compare' });
  });

  it('对比篮满 3 个：第 4 个加入提示 warn toast「对比篮最多 3 个阵容，请先移出部分阵容」', async () => {
    const comps = [
      makeComp({ id: 'c1', name: '阵容一' }),
      makeComp({ id: 'c2', name: '阵容二' }),
      makeComp({ id: 'c3', name: '阵容三' }),
      makeComp({ id: 'c4', name: '阵容四' }),
    ];
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    renderComps();
    await flush();

    for (const name of ['阵容一', '阵容二', '阵容三']) {
      const card = screen.getByRole('button', { name: `${name}，点击查看详情` });
      fireEvent.click(within(card).getByRole('button', { name: '+ 对比' }));
    }
    const bar = document.querySelector('.compare-bar') as HTMLElement;
    expect(bar).toHaveTextContent('对比篮已选 3 / 3');

    const card4 = screen.getByRole('button', { name: '阵容四，点击查看详情' });
    fireEvent.click(within(card4).getByRole('button', { name: '+ 对比' }));
    expect(screen.getByText('对比篮最多 3 个阵容，请先移出部分阵容')).toHaveClass('toast-warn');
    expect(within(card4).getByRole('button', { name: '+ 对比' })).toHaveAttribute('aria-pressed', 'false');
    expect(bar).toHaveTextContent('对比篮已选 3 / 3');
  });
});
