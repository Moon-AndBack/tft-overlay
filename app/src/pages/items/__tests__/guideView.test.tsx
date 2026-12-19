import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemsGuideResponse } from '../../../types';
import { itemDetail, itemStats, itemsGuide } from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import {
  deferred,
  flush,
  q,
  qa,
  renderItemsPage,
} from './helpers';
import {
  makeGuideResponse,
  makeItemDetailResponse,
  makeStandardGuide,
  makeStatsResponse,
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

function setupStandard() {
  const guide = makeStandardGuide();
  itemsGuideMock.mockResolvedValue(guide.response);
  itemStatsMock.mockResolvedValue(makeStatsResponse([]));
  itemDetailMock.mockResolvedValue(makeItemDetailResponse());
  return guide;
}

function compPick(container: HTMLElement, name: string): HTMLElement {
  const cell = qa(container, '.item-comp-cell').find(
    (el) => el.querySelector('.comp-pick-name')?.textContent === name,
  );
  if (!cell) throw new Error(`未找到散件：${name}`);
  return q(cell, '.comp-pick-btn');
}

function resultNames(container: HTMLElement): string[] {
  return qa(container, '.item-result-row .item-result-name').map((el) => el.textContent ?? '');
}

beforeEach(() => {
  dataCache.clearCache();
  itemsGuideMock.mockReset();
  itemStatsMock.mockReset();
  itemDetailMock.mockReset();
});

describe('装备图鉴：loading / error / empty / 缓存回退', () => {
  it('loading → 成功：骨架/状态栏，概览显示装备数、散件数、版本、更新时间', async () => {
    const guide = makeStandardGuide();
    const pending = deferred<ItemsGuideResponse>();
    itemsGuideMock.mockReturnValueOnce(pending.promise);
    itemStatsMock.mockResolvedValue(makeStatsResponse([]));
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    const { box, container } = renderItemsPage();

    expect(screen.getByText('正在加载装备图鉴…')).toBeInTheDocument();
    expect(qa(container, '.skeleton-card')).toHaveLength(3);
    expect(box.current?.status.loading).toBe(true);
    expect(q(container, '.comps-overview')).toHaveAttribute('hidden');

    await act(async () => {
      pending.resolve(guide.response);
      await pending.promise;
    });
    await screen.findByText('合成速查');
    expect(screen.getByText('全部装备')).toBeInTheDocument();
    const overview = q(container, '.overview-line');
    expect(overview).toHaveTextContent(`共 ${guide.items.length} 件装备`);
    expect(overview).toHaveTextContent('基础散件 3 件');
    expect(overview).toHaveTextContent('数据更新于');
    expect(overview).toHaveTextContent('版本 19.2');
    expect(q(container, '.comps-overview')).not.toHaveAttribute('hidden');
    expect(box.current?.status.loading).toBe(false);
    expect(box.current?.status.error).toBeNull();
    expect(box.current?.status.cache).toEqual(guide.response.cache);
    expect(box.current?.status.meta).toEqual(guide.response.meta);
    expect(itemsGuideMock).toHaveBeenCalledTimes(1);
    // 图鉴模式不预取排行统计（enabled=false），避免多余请求
    expect(itemStatsMock).not.toHaveBeenCalled();
  });

  it('缓存命中不请求图鉴 API；patch≠version 显示补丁；fromCache 显示离线标记而非错误', async () => {
    const guide = makeStandardGuide({
      meta: { patch: '19.3', version: '19.2', updatedAt: null },
      cache: { fromCache: true, cachedAt: '2026-12-17T08:05:00.000Z' },
    });
    dataCache.setItemsGuide(guide.response);
    itemsGuideMock.mockResolvedValue(guide.response);
    itemStatsMock.mockResolvedValue(makeStatsResponse([]));
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    const { box, container } = renderItemsPage();

    await screen.findByText('合成速查');
    expect(itemsGuideMock).not.toHaveBeenCalled();
    const overview = q(container, '.overview-line');
    expect(overview).toHaveTextContent('版本 19.2');
    expect(overview).toHaveTextContent('补丁 19.3');
    expect(overview).not.toHaveTextContent('数据更新于');
    expect(within(q(container, '.comps-overview')).getByText('当前为离线缓存回退')).toBeInTheDocument();
    expect(box.current?.status.cache).toEqual({ fromCache: true, cachedAt: '2026-12-17T08:05:00.000Z' });
    expect(box.current?.status.error).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('图鉴加载失败显示错误态 + toast，点击重试恢复成功', async () => {
    const guide = makeStandardGuide();
    itemsGuideMock.mockRejectedValueOnce(new Error('图鉴炸了')).mockResolvedValueOnce(guide.response);
    itemStatsMock.mockResolvedValue(makeStatsResponse([]));
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    const { box } = renderItemsPage();

    await screen.findByText('加载装备图鉴失败');
    expect(screen.getAllByText(/图鉴炸了/).length).toBeGreaterThanOrEqual(2);
    expect(box.current?.status.error).toBe('图鉴炸了');
    expect(box.current?.status.loading).toBe(false);
    expect(itemsGuideMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await screen.findByText('合成速查');
    expect(itemsGuideMock).toHaveBeenCalledTimes(2);
    expect(box.current?.status.error).toBeNull();
  });

  it('图鉴空数据展示空态，重新加载会强制刷新', async () => {
    itemsGuideMock.mockResolvedValue(makeGuideResponse());
    itemStatsMock.mockResolvedValue(makeStatsResponse([]));
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    renderItemsPage();

    await screen.findByText('暂无装备数据');
    expect(screen.getByText('op.gg 未返回装备图鉴内容，可稍后点击刷新重试。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));
    await flush();
    expect(itemsGuideMock).toHaveBeenCalledTimes(2);
  });
});

describe('合成速查', () => {
  it('选 1 件列出含它的成装；选 2 件配方命中排最前高亮；第 3 个 toast 警告；取消/清空', async () => {
    setupStandard();
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');

    expect(screen.getByText(/点散件/)).toBeInTheDocument();
    expect(q(container, '.items-craft-hint').textContent).toBe(
      '点散件图标选择：选 1 件列出含它的可合成成装，再选第 2 件高亮两者配方；再次点击取消。点散件名称可查看详情。',
    );
    expect(screen.queryByRole('button', { name: '清空选择' })).toBeNull();
    expect(qa(container, '.item-comp-cell')).toHaveLength(3);

    fireEvent.click(compPick(container, '大剑'));
    expect(compPick(container, '大剑')).toHaveAttribute('aria-pressed', 'true');
    expect(compPick(container, '大剑')).toHaveAttribute('title', '取消选择 大剑');
    expect(q(container, '.comp-pick-order').textContent).toBe('1');
    expect(screen.getByText('含所选散件可合成 2 件成装')).toBeInTheDocument();
    expect(resultNames(container)).toEqual(['无尽之刃', '海克斯枪刃']);
    expect(q(container, '.items-craft-result-head')).toHaveTextContent(
      '含所选散件的可合成成装（2 件）',
    );

    fireEvent.click(compPick(container, '大棒'));
    expect(screen.getByText('配方命中 1 件 · 含所选散件的成装共 4 件')).toBeInTheDocument();
    expect(q(container, '.craft-selected-row')).toHaveTextContent('海克斯枪刃');
    expect(resultNames(container)).toEqual([
      '海克斯枪刃',
      '无尽之刃',
      '灭世者之帽',
      '鬼索的狂暴之刃',
    ]);
    const rows = qa(container, '.item-result-row');
    expect(rows[0]).toHaveClass('is-recipe-match');
    expect(rows[0].querySelector('.tag-core')?.textContent).toBe('配方命中');
    expect(rows[1]).not.toHaveClass('is-recipe-match');
    expect(q(container, '.items-craft-result-head')).toHaveTextContent(
      '配方高亮（优先展示配方命中的成装）（4 件）',
    );

    fireEvent.click(compPick(container, '锁子甲'));
    expect(
      screen.getByText('最多选择 2 个基础散件，请先取消一个已选散件'),
    ).toBeInTheDocument();
    expect(compPick(container, '锁子甲')).toHaveAttribute('aria-pressed', 'false');
    expect(compPick(container, '大剑')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(compPick(container, '大剑'));
    expect(screen.getByText('含所选散件可合成 3 件成装')).toBeInTheDocument();
    expect(resultNames(container)).toEqual(['海克斯枪刃', '灭世者之帽', '鬼索的狂暴之刃']);

    fireEvent.click(screen.getByRole('button', { name: '清空选择' }));
    expect(screen.getByText(/点散件/)).toBeInTheDocument();
    expect(qa(container, '.item-result-row')).toHaveLength(0);
    expect(compPick(container, '大棒')).toHaveAttribute('aria-pressed', 'false');
  });

  it('无配方命中时显示提示与含任一散件的并集列表', async () => {
    setupStandard();
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');

    fireEvent.click(compPick(container, '大剑'));
    fireEvent.click(compPick(container, '锁子甲'));
    expect(q(container, '.craft-selected-row')).toHaveTextContent('这两件散件没有对应的成装');
    expect(screen.getByText('配方命中 0 件 · 含所选散件的成装共 4 件')).toBeInTheDocument();
    // 并集：大剑→无尽/枪刃；锁子甲→鬼索/神秘装备（双锁子甲）
    expect(resultNames(container)).toEqual([
      '无尽之刃',
      '海克斯枪刃',
      '鬼索的狂暴之刃',
      '神秘装备',
    ]);
    expect(qa(container, '.item-result-row.is-recipe-match')).toHaveLength(0);
    expect(q(container, '.items-craft-result-head')).toHaveTextContent(
      '含所选散件的可合成成装（4 件）',
    );
  });
});

describe('全部装备与搜索防抖', () => {
  it('搜索 140ms 防抖：同时过滤合成结果与全部装备；清空立即恢复；无结果空态', async () => {
    const guide = setupStandard();
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');
    fireEvent.click(compPick(container, '大剑'));

    const input = screen.getByLabelText('搜索装备');
    fireEvent.change(input, { target: { value: '枪刃' } });
    // 防抖期间内容尚未更新
    expect(resultNames(container)).toEqual(['无尽之刃', '海克斯枪刃']);
    await waitFor(
      () =>
        expect(q(container, '.items-craft-result-head')).toHaveTextContent(
          '含所选散件的可合成成装（1 件 · 搜索「枪刃」）',
        ),
      { timeout: 1000 },
    );
    expect(resultNames(container)).toEqual(['海克斯枪刃']);
    expect(qa(container, '.item-row')).toHaveLength(1);
    expect(q(container, '.items-all-head .section-meta')).toHaveTextContent(
      `搜索「枪刃」：1 / ${guide.items.length} 件`,
    );

    fireEvent.change(input, { target: { value: '不存在' } });
    await screen.findByText('没有匹配的装备', undefined, { timeout: 1000 });
    expect(screen.getByText('没有找到名称包含「不存在」的装备。')).toBeInTheDocument();
    expect(screen.getByText('暂无可展示的合成结果')).toBeInTheDocument();
    expect(
      screen.getByText('可合成结果中没有名称包含「不存在」的成装。'),
    ).toBeInTheDocument();

    const emptyBox = q(container, '.items-all-section .state-box');
    fireEvent.click(within(emptyBox).getByRole('button', { name: '清空搜索' }));
    expect(input).toHaveValue('');
    expect(qa(container, '.item-row')).toHaveLength(guide.items.length);
    expect(resultNames(container)).toEqual(['无尽之刃', '海克斯枪刃']);
    expect(container.querySelector('.search-clear')).toBeNull();
  });

  it('全部装备：固定类别顺序 + 未知类别、配方 mini、不可合成标签、描述清洗、空态清空搜索', async () => {
    const guide = makeStandardGuide();
    itemsGuideMock.mockResolvedValue(guide.response);
    itemStatsMock.mockResolvedValue(makeStatsResponse([]));
    itemDetailMock.mockResolvedValue(makeItemDetailResponse());
    const { container } = renderItemsPage();
    await screen.findByText('全部装备');

    const groups = qa(container, '.items-group');
    expect(groups.map((el) => el.getAttribute('data-category'))).toEqual([
      'component',
      'core',
      'radiant',
      'artifact',
      'emblem',
      'support',
      'weird',
    ]);
    expect(q(groups[0], '.items-group-title').textContent).toBe('基础装备');
    expect(q(groups[1], '.items-group-title').textContent).toBe('成装');
    expect(q(groups[1], '.items-group-count').textContent).toBe('5 件');
    expect(q(groups[0], '.items-group-count').textContent).toBe('3 件');
    // 已知类别不再展示 raw code（分组只显示中文标题）
    expect(container.querySelector('.items-group-raw')).toBeNull();
    expect(q(groups[0], '.items-group-head').textContent).not.toContain('component');
    expect(q(groups[1], '.items-group-head').textContent).not.toContain('core');
    const weirdGroup = groups[groups.length - 1];
    expect(q(weirdGroup, '.items-group-title').textContent).toBe('weird');
    expect(q(container, '.items-all-head .section-meta')).toHaveTextContent(
      `共 ${guide.items.length} 件 · 按类别分组`,
    );

    const rows = qa(container, '.item-row');
    const ieRow = rows.find((el) => el.querySelector('.item-row-name')?.textContent === '无尽之刃');
    if (!ieRow) throw new Error('未找到无尽之刃行');
    expect(qa(ieRow, '.item-row-recipe-mini .item-mini-icon')).toHaveLength(2);
    expect(q(ieRow, '.item-row-recipe-mini')).toHaveAttribute('title', '大剑 + 大剑');
    expect(q(ieRow, '.item-row-recipe-names').textContent).toBe('大剑 + 大剑');
    expect(q(ieRow, '.item-row-desc').textContent).toBe('造成 （攻击力加成） 伤害，忽略此处');

    const uncRow = rows.find((el) => el.querySelector('.item-row-name')?.textContent === '禁忌雕像');
    if (!uncRow) throw new Error('未找到禁忌雕像行');
    expect(within(uncRow).getByText('不可合成')).toBeInTheDocument();
    expect(uncRow.querySelector('.item-row-recipe-mini')).toBeNull();
    expect(uncRow.querySelector('.item-row-desc')).toBeNull();

    const noRecipeRow = rows.find((el) => el.querySelector('.item-row-name')?.textContent === '无配方核心');
    if (!noRecipeRow) throw new Error('未找到无配方核心行');
    expect(noRecipeRow.querySelector('.item-row-recipe-mini')).toBeNull();
    expect(within(noRecipeRow).queryByText('不可合成')).toBeNull();

    fireEvent.change(screen.getByLabelText('搜索装备'), { target: { value: '神秘' } });
    await waitFor(() => expect(qa(container, '.items-group')).toHaveLength(1), { timeout: 1000 });
    expect(q(container, '.items-group')).toHaveAttribute('data-category', 'weird');

    fireEvent.change(screen.getByLabelText('搜索装备'), { target: { value: '不存在' } });
    await screen.findByText('没有匹配的装备', undefined, { timeout: 1000 });
    expect(screen.getByText('没有找到名称包含「不存在」的装备。')).toBeInTheDocument();
    const emptyBox = q(container, '.items-all-section .state-box');
    fireEvent.click(within(emptyBox).getByRole('button', { name: '清空搜索' }));
    expect(screen.getByLabelText('搜索装备')).toHaveValue('');
    await waitFor(() => expect(qa(container, '.items-group')).toHaveLength(7));
  });
});
