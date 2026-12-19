import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { Comp } from '../../../types';
import { dataCache } from '../../../lib/dataCache';
import {
  makeBuild,
  makeBuildItem,
  makeChampion,
  makeChampionListResponse,
  makeComp,
  makeCompsResponse,
  makeDetailResponse,
  makeStats,
  makeUnit,
} from './fixtures';
import { renderChampionsPage } from './harness';

vi.mock('../../../api', () => ({
  champions: vi.fn(),
  championDetail: vi.fn(),
  comps: vi.fn(),
  compDetail: vi.fn(),
  augments: vi.fn(),
  itemsGuide: vi.fn(),
  itemStats: vi.fn(),
}));

const championsMock = vi.mocked(api.champions);
const championDetailMock = vi.mocked(api.championDetail);
const compsMock = vi.mocked(api.comps);

beforeEach(() => {
  vi.clearAllMocks();
  dataCache.clearCache();
});

const ahri = makeChampion({
  key: 'CH_A',
  name: '阿狸',
  cost: 3,
  stats: makeStats({ avgPlacement: 4.2, totalCount: 100 }),
});

function makeSingle(index: number) {
  const n = index + 1;
  return makeBuild({
    itemCount: 1000 - n,
    avgPlacement: 3 + (n % 5) * 0.1,
    top4Rate: 0.5,
    winRate: 0.1,
    totalChampionCount: 500,
    items: [makeBuildItem({ key: `S${n}`, name: `单装-${n}`, category: 'core' })],
  });
}

function tabsDetail() {
  return makeDetailResponse(ahri, {
    builds: [
      makeBuild({
        itemCount: 120,
        totalChampionCount: 500,
        items: [
          makeBuildItem({ key: 'B1', name: '无尽之刃' }),
          makeBuildItem({ key: 'B2', name: '珠光护手' }),
          makeBuildItem({ key: 'B3', name: '灭世者的死亡之帽' }),
        ],
      }),
    ],
    singleItems: Array.from({ length: 21 }, (_, index) => makeSingle(index)),
  });
}

function fitComp(): Comp {
  return makeComp({
    id: 'fit-1',
    name: '法师阵容',
    tier: 'S',
    rank: 1,
    units: [makeUnit({ key: 'CH_A', name: '阿狸', cost: 3, isCore: true })],
    flexUnits: [],
  });
}

async function openTabs() {
  championsMock.mockResolvedValue(makeChampionListResponse([ahri]));
  championDetailMock.mockResolvedValue(tabsDetail());
  compsMock.mockResolvedValue(makeCompsResponse([fitComp()]));
  const utils = renderChampionsPage();
  await screen.findByText('阿狸');
  fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
  await screen.findByRole('tab', { name: '出装排行' });
  return utils;
}

describe('英雄详情顶级 tab：出装排行 / 适配阵容', () => {
  it('默认出装排行可见、适配阵容 hidden；切到适配阵容只显示 fit 且不改滚动；切回恢复出装排行', async () => {
    const { container } = await openTabs();
    const topTabs = screen.getByRole('tablist', { name: '出装排行与适配阵容' });
    const rankTab = within(topTabs).getByRole('tab', { name: '出装排行' });
    const fitTab = within(topTabs).getByRole('tab', { name: '适配阵容' });
    const buildPanel = container.querySelector('[data-detail-panel="builds"]') as HTMLElement;
    const fitPanel = container.querySelector('[data-detail-panel="fit"]') as HTMLElement;

    expect(rankTab).toHaveAttribute('aria-selected', 'true');
    expect(rankTab).toHaveAttribute('aria-controls', buildPanel.id);
    expect(fitTab).toHaveAttribute('aria-selected', 'false');
    expect(fitTab).toHaveAttribute('aria-controls', fitPanel.id);
    expect(buildPanel).toHaveAttribute('role', 'tabpanel');
    expect(buildPanel).toHaveAttribute('aria-labelledby', rankTab.id);
    expect(buildPanel).not.toHaveAttribute('hidden');
    expect(buildPanel).toBeVisible();
    expect(fitPanel).toHaveAttribute('hidden');
    expect(container.querySelector('#champ-build-rank')).toBeVisible();
    expect(screen.getByText('套装 · 1 条')).toBeVisible();
    expect(screen.getByRole('tabpanel', { name: '出装排行' })).toBe(buildPanel);
    expect(screen.queryByRole('tabpanel', { name: '适配阵容' })).toBeNull();

    await waitFor(() => expect(screen.getByText('法师阵容')).toBeInTheDocument());
    expect(screen.getByText('法师阵容')).not.toBeVisible();
    expect(container.querySelector('#champ-fit-section')).not.toBeVisible();

    const scroll = container.querySelector('.champions-page > .page-scroll') as HTMLElement;
    scroll.scrollTop = 160;

    fireEvent.click(fitTab);
    expect(fitTab).toHaveAttribute('aria-selected', 'true');
    expect(rankTab).toHaveAttribute('aria-selected', 'false');
    expect(buildPanel).toHaveAttribute('hidden');
    expect(fitPanel).not.toHaveAttribute('hidden');
    expect(screen.getByRole('tabpanel', { name: '适配阵容' })).toBe(fitPanel);
    expect(screen.queryByRole('tabpanel', { name: '出装排行' })).toBeNull();
    expect(screen.getByText('法师阵容')).toBeVisible();
    expect(container.querySelector('#champ-fit-section .section-meta')).toHaveTextContent('1 个阵容');
    expect(scroll.scrollTop).toBe(160);

    fireEvent.click(rankTab);
    expect(rankTab).toHaveAttribute('aria-selected', 'true');
    expect(fitTab).toHaveAttribute('aria-selected', 'false');
    expect(buildPanel).not.toHaveAttribute('hidden');
    expect(fitPanel).toHaveAttribute('hidden');
    expect(screen.getByRole('tabpanel', { name: '出装排行' })).toBe(buildPanel);
    expect(screen.queryByRole('tabpanel', { name: '适配阵容' })).toBeNull();
    expect(screen.getByText('法师阵容')).not.toBeVisible();
    expect(screen.getByText('套装 · 1 条')).toBeVisible();
    expect(scroll.scrollTop).toBe(160);
    expect(championDetailMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledTimes(1);
  });

  it('切回出装排行保留内层 单装 子 tab / 类别 / 搜索 / 排序 / 页码，且不重复请求', async () => {
    const { container } = await openTabs();
    const buildSection = container.querySelector('#champ-build-rank') as HTMLElement;
    const singleTab = within(buildSection).getByRole('tab', { name: /^单装/ });
    fireEvent.click(singleTab);
    expect(singleTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(within(buildSection).getByRole('button', { name: '成装' }));
    expect(within(buildSection).getByRole('button', { name: '成装' })).toHaveAttribute('aria-pressed', 'true');

    const placementBtn = within(buildSection).getByRole('button', { name: /平均名次/ });
    fireEvent.click(placementBtn);
    expect(placementBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(buildSection).getByRole('button', { name: '切换升降序' })).toHaveTextContent('升序 ↑');

    const search = within(buildSection).getByRole('searchbox', { name: '搜索装备' });
    fireEvent.change(search, { target: { value: '单装' } });
    expect(within(buildSection).getByText('单装 · 21 条')).toBeInTheDocument();
    fireEvent.click(within(buildSection).getByRole('button', { name: '下一页' }));
    expect(container.querySelector('#champ-build-rank .build-pager-info')).toHaveTextContent('第 2 / 2 页');
    expect(container.querySelectorAll('#champ-build-rank .build-list-row')).toHaveLength(1);

    fireEvent.click(screen.getByRole('tab', { name: '适配阵容' }));
    expect(container.querySelector('[data-detail-panel="builds"]')).toHaveAttribute('hidden');
    expect(await screen.findByText('法师阵容')).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: '出装排行' }));
    expect(container.querySelector('[data-detail-panel="builds"]')).not.toHaveAttribute('hidden');
    expect(container.querySelector('[data-detail-panel="fit"]')).toHaveAttribute('hidden');
    expect(within(buildSection).getByRole('tab', { name: /^单装/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(buildSection).getByRole('tab', { name: /^套装/ })).toHaveAttribute('aria-selected', 'false');
    expect(within(buildSection).getByRole('button', { name: '成装' })).toHaveAttribute('aria-pressed', 'true');
    expect(placementBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(buildSection).getByRole('button', { name: '切换升降序' })).toHaveTextContent('升序 ↑');
    expect(search).toHaveValue('单装');
    expect(within(buildSection).getByText('单装 · 21 条')).toBeInTheDocument();
    expect(container.querySelector('#champ-build-rank .build-pager-info')).toHaveTextContent('第 2 / 2 页');
    expect(container.querySelectorAll('#champ-build-rank .build-list-row')).toHaveLength(1);
    expect(championDetailMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledTimes(1);
  });
});
