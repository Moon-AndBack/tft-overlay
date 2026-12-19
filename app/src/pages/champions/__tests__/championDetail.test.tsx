import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { Champion, ChampionDetailResponse, Comp } from '../../../types';
import { dataCache } from '../../../lib/dataCache';
import { chooseOption, selectOptions, selectValue } from '../../../test/select';
import {
  makeBuild,
  makeBuildItem,
  makeChampion,
  makeChampionListResponse,
  makeComp,
  makeCompsResponse,
  makeDetailResponse,
  makeStats,
  makeTrait,
  makeUnit,
  json,
} from './fixtures';
import { flushPromises, renderChampionsPage } from './harness';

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

function listChampions(): Champion[] {
  return [
    makeChampion({ key: 'CH_A', name: '阿狸', cost: 3, stats: makeStats({ avgPlacement: 4.2, totalCount: 100 }) }),
    makeChampion({ key: 'CH_B', name: '盖伦', cost: 1, stats: makeStats({ avgPlacement: 4.5, totalCount: 50 }) }),
  ];
}

function richChampion(): Champion {
  return makeChampion({
    key: 'CH_A',
    name: '阿狸',
    cost: 3,
    role: 'carry',
    traits: [
      { key: 'T1', name: '法师', imageUrl: 'https://img.test/t1.png' },
      { key: 'T2', name: 'K/DA', imageUrl: 'https://img.test/t2.png' },
    ],
    ability: {
      name: '欺诈宝珠',
      description: '造成 %i:scaleAP% 伤害并移除 %i:unknown% 标记',
      imageUrl: 'https://img.test/ability.png',
    },
    stats: makeStats({ totalCount: 1000, avgPlacement: 4.12, top4Rate: 0.52, winRate: 0.13 }),
    unlock: ['达到 9 级'],
  });
}

function detailResponse() {
  const resp = makeDetailResponse(richChampion(), {
    builds: [
      makeBuild({
        itemCount: 120,
        totalChampionCount: 400,
        items: [
          makeBuildItem({ key: 'I1', name: '无尽之刃' }),
          makeBuildItem({ key: 'I2', name: '珠光护手' }),
          makeBuildItem({ key: 'I3', name: '灭世者的死亡之帽' }),
        ],
      }),
      makeBuild({
        itemCount: 100,
        totalChampionCount: 400,
        items: [
          makeBuildItem({ key: 'I4', name: '蓝霸符' }),
          makeBuildItem({ key: 'I5', name: '法爆' }),
          makeBuildItem({ key: 'I6', name: '科技枪' }),
        ],
      }),
    ],
    singleItems: [
      makeBuild({
        itemCount: 130,
        totalChampionCount: 400,
        items: [makeBuildItem({ key: 'S1', name: '成装-无尽', category: 'core' })],
      }),
      makeBuild({
        itemCount: 99,
        totalChampionCount: 400,
        items: [makeBuildItem({ key: 'S2', name: '成装-99场', category: 'core' })],
      }),
    ],
  });
  return { ...resp, baseStats: { hp: 650, damage: 45, armor: { base: 30 } } };
}

function fitComp(overrides: Partial<Comp> = {}): Comp {
  return makeComp({
    id: 'fit-1',
    name: '法师阵容',
    tier: 'S',
    rank: 2,
    cost: 24,
    level: 9,
    units: [
      makeUnit({
        key: 'CH_A',
        name: '阿狸',
        cost: 3,
        isCore: true,
        star: 2,
        items: [{ key: 'I1', name: '无尽之刃', imageUrl: 'https://img.test/i1.png' }],
      }),
    ],
    flexUnits: [],
    traits: [makeTrait({ key: 'T1', name: '法师', count: 4, style: 'gold' })],
    ...overrides,
  });
}

describe('英雄详情：进入、展示与返回', () => {
  it('加载详情与适配阵容；头卡/技能/基础属性后为顶级 tab（出装排行/适配阵容）；返回恢复滚动并保留筛选，重进标签重置', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse(listChampions()));
    championDetailMock.mockResolvedValue(detailResponse());
    compsMock.mockResolvedValue(makeCompsResponse([fitComp()]));
    const { container } = renderChampionsPage();
    await screen.findByText('阿狸');

    // 列表筛选 3 费，并模拟已滚动
    fireEvent.click(screen.getByRole('button', { name: '3 费' }));
    expect(container.querySelectorAll('.champ-card')).toHaveLength(1);
    const listScroll = container.querySelector('.champions-page > .page-scroll') as HTMLElement;
    listScroll.scrollTop = 180;

    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
    // 详情加载中：顶部固定工具栏（返回 + 段位选择器）已渲染，段位默认 ALL
    expect(screen.getByText('正在加载英雄详情…')).toBeInTheDocument();
    expect(container.querySelector('.champs-toolbar')).toBeInTheDocument();
    expect(selectValue('段位')).toBe('ALL');

    expect(await screen.findByText('欺诈宝珠')).toBeInTheDocument();
    expect(championDetailMock).toHaveBeenCalledWith('CH_A', { region: 'global', tier: 'ALL' });
    expect(compsMock).toHaveBeenCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(championDetailMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledTimes(1);

    // 顶级 tab 默认出装排行：出装排行可见、适配阵容 hidden
    const topTabs = screen.getByRole('tablist', { name: '出装排行与适配阵容' });
    const topRankTab = within(topTabs).getByRole('tab', { name: '出装排行' });
    const topFitTab = within(topTabs).getByRole('tab', { name: '适配阵容' });
    const buildPanel = container.querySelector('[data-detail-panel="builds"]') as HTMLElement;
    const fitPanel = container.querySelector('[data-detail-panel="fit"]') as HTMLElement;
    expect(topRankTab).toHaveAttribute('aria-selected', 'true');
    expect(topFitTab).toHaveAttribute('aria-selected', 'false');
    expect(topRankTab).toHaveAttribute('aria-controls', buildPanel.id);
    expect(topFitTab).toHaveAttribute('aria-controls', fitPanel.id);
    expect(buildPanel).not.toHaveAttribute('hidden');
    expect(fitPanel).toHaveAttribute('hidden');

    // 顶部返回栏 + 段位选择器
    expect(screen.getByRole('button', { name: '← 返回英雄列表' })).toBeInTheDocument();
    expect(screen.getByText('段位 全部段位 · 区域 全球')).toHaveClass('champ-detail-ctx');

    // 头卡（ChampionHero）
    const hero = container.querySelector('.champ-hero') as HTMLElement;
    expect(hero.querySelector('.champ-hero-name')).toHaveTextContent('阿狸');
    expect(hero.querySelector('.champ-hero-avatar')).toHaveClass('champ-hero-avatar', 'cost-3', 'is-unlock');
    expect(hero.querySelector('.champ-hero-avatar-wrap')).toHaveAttribute('title', '解锁条件：达到 9 级');
    expect(hero.querySelector('.unlock-badge')).toHaveTextContent('解');
    expect(hero.querySelector('.champ-unlock-text')).toHaveTextContent('达到 9 级');
    expect(Array.from(hero.querySelectorAll('.champ-hero-tags .tag')).map((el) => el.textContent)).toEqual([
      '3 费',
      '核心输出',
      '段位 全部段位',
    ]);
    expect(Array.from(hero.querySelectorAll('.champ-hero-traits .trait-name')).map((el) => el.textContent)).toEqual([
      '法师',
      'K/DA',
    ]);
    expect(Array.from(hero.querySelectorAll('.champ-stat-grid .stat-label')).map((el) => el.textContent)).toEqual([
      '场次',
      '平均名次',
      '前四率',
      '吃鸡率',
    ]);
    expect(Array.from(hero.querySelectorAll('.champ-stat-grid .stat-value')).map((el) => el.textContent)).toEqual([
      '1,000',
      '4.12',
      '52.00%',
      '13.00%',
    ]);
    expect(hero.querySelector('.section-meta')).toHaveTextContent('区域 全球');
    expect(hero.textContent).not.toContain('ALL');
    expect(hero.textContent).not.toContain('global');

    // 技能：描述先过 sanitizeGameText
    const ability = container.querySelector('.champ-ability') as HTMLElement;
    expect(ability.querySelector('.champ-ability-name')).toHaveTextContent('欺诈宝珠');
    const abilityDesc = ability.querySelector('.champ-ability-desc') as HTMLElement;
    expect(abilityDesc).toHaveClass('selectable');
    expect(abilityDesc.textContent).toContain('（法强加成）');
    expect(abilityDesc.textContent).toContain('伤害并移除');
    expect(abilityDesc.textContent).toContain('标记');
    expect(abilityDesc.textContent).not.toContain('%i:');
    expect(abilityDesc.textContent).not.toContain('unknown');

    // 基础属性（按旧字段探测）
    const baseStats = Array.from(container.querySelectorAll('.champ-base-stat'));
    expect(baseStats.map((el) => el.querySelector('.muted')?.textContent)).toEqual(['生命值', '攻击力', '护甲']);
    expect(baseStats.map((el) => el.querySelector('strong')?.textContent)).toEqual(['650', '45', '30']);

    // 出装排行：内层默认「套装」、按场次降序展示三件套图标（2 条）
    expect(container.querySelector('#champ-build-rank')).toBeInTheDocument();
    const buildSection = container.querySelector('#champ-build-rank') as HTMLElement;
    expect(within(buildSection).getByRole('tab', { name: /^套装/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(buildSection).getByRole('tab', { name: /^单装/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('套装 · 2 条')).toBeInTheDocument();
    expect(container.querySelectorAll('#champ-build-rank .build-list-row')).toHaveLength(2);
    const firstRowTds = Array.from(container.querySelectorAll('#champ-build-rank .build-list-row')[0].querySelectorAll('td'));
    expect(firstRowTds[firstRowTds.length - 1]).toHaveTextContent('120');

    // 区块顺序：头卡 → 技能 → 基础属性 → 顶级 tab 容器（出装排行 / 适配阵容）
    const detail = container.querySelector('.champ-detail') as HTMLElement;
    expect(Array.from(detail.children).map((el) => el.className.split(' ')[0])).toEqual([
      'card',
      'detail-section',
      'detail-section',
      'detail-section',
    ]);
    expect(Array.from(detail.children).map((el) => el.className.split(' ')[1])).toEqual([
      'champ-hero',
      'card-soft',
      'card-soft',
      'card-soft',
    ]);
    expect(detail.children[1]).toHaveClass('champ-ability');
    expect(detail.children[2]).toHaveClass('champ-base-stats-section');
    const tabHost = detail.children[3] as HTMLElement;
    expect(tabHost).toHaveClass('detail-tab-section');
    expect(tabHost.querySelector('#champ-build-rank')).toBe(buildSection);
    expect(tabHost.querySelector('#champ-fit-section')).not.toBeNull();

    // 切到顶级「适配阵容」tab：只显示 fit、出装排行 hidden；数据就绪展示阵容
    fireEvent.click(topFitTab);
    expect(topFitTab).toHaveAttribute('aria-selected', 'true');
    expect(topRankTab).toHaveAttribute('aria-selected', 'false');
    expect(buildPanel).toHaveAttribute('hidden');
    expect(fitPanel).not.toHaveAttribute('hidden');
    expect(await screen.findByText('法师阵容')).toBeVisible();
    expect(container.querySelector('#champ-fit-section .section-meta')).toHaveTextContent('1 个阵容');

    // 切回顶级「出装排行」tab：只显示出装排行，适配阵容 hidden；子 tab 仍为套装
    fireEvent.click(topRankTab);
    expect(topRankTab).toHaveAttribute('aria-selected', 'true');
    expect(topFitTab).toHaveAttribute('aria-selected', 'false');
    expect(buildPanel).not.toHaveAttribute('hidden');
    expect(fitPanel).toHaveAttribute('hidden');
    expect(screen.getByText('法师阵容')).not.toBeVisible();
    expect(screen.getByText('套装 · 2 条')).toBeVisible();

    // 切换到内层「单装」tab：全部单件（含 99 场），显示图标+名称，只局部更新，不重新请求详情/阵容
    const singleTab = within(buildSection).getByRole('tab', { name: /^单装/ });
    fireEvent.click(singleTab);
    expect(singleTab).toHaveAttribute('aria-selected', 'true');
    expect(within(buildSection).getByRole('tab', { name: /^套装/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('单装 · 2 条')).toBeInTheDocument();
    expect(screen.getByText('成装-无尽')).toBeInTheDocument();
    expect(screen.getByText('成装-99场')).toBeInTheDocument();
    expect(container.querySelectorAll('#champ-build-rank .build-list-row')).toHaveLength(2);
    expect(container.querySelector('#champ-build-rank .build-list-panel')).toHaveAttribute('data-build-panel', 'items');
    const singleCounts = Array.from(container.querySelectorAll('#champ-build-rank .build-list-row')).map(
      (row) => row.querySelectorAll('td')[4]?.textContent,
    );
    expect(singleCounts).toEqual(['130', '99']);
    expect(championDetailMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledTimes(1);

    // 返回列表：保留搜索/费用筛选与名次排序，恢复滚动
    fireEvent.click(screen.getByRole('button', { name: '← 返回英雄列表' }));
    expect(container.querySelector('.champs-toolbar')).toBeInTheDocument();
    expect(container.querySelector('#champ-detail-body')).toBeNull();
    expect(screen.getByRole('button', { name: '3 费' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('.champ-card')).toHaveLength(1);
    expect(container.querySelector('.list-summary')).toHaveTextContent(
      '显示 1 / 2 名英雄 · 费用筛选 3 费 · 按平均名次排行',
    );
    const restoredScroll = container.querySelector('.champions-page > .page-scroll') as HTMLElement;
    expect(restoredScroll).not.toBe(listScroll);
    expect(restoredScroll.scrollTop).toBe(180);
    // 返回不重新拉取列表（缓存命中保持）
    expect(championsMock).toHaveBeenCalledTimes(1);
    await flushPromises();

    // 再次进入：顶级 tab 回到默认「出装排行」，出装列表回到默认「套装」tab；详情/阵容命中缓存不重复请求
    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
    expect(screen.getByText('欺诈宝珠')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '出装排行' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '适配阵容' })).toHaveAttribute('aria-selected', 'false');
    expect(container.querySelector('[data-detail-panel="fit"]')).toHaveAttribute('hidden');
    const reBuildSection = container.querySelector('#champ-build-rank') as HTMLElement;
    expect(within(reBuildSection).getByRole('tab', { name: /^套装/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(reBuildSection).getByRole('tab', { name: /^单装/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('套装 · 2 条')).toBeInTheDocument();
    expect(screen.queryByText('成装-99场')).toBeNull();
    expect(container.querySelectorAll('#champ-build-rank .build-list-row')).toHaveLength(2);
    expect(championDetailMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledTimes(1);
  });

  it('段位选择：默认 ALL 并带选项；切换后详情按新 tier 重新请求、适配阵容不重复请求；切回命中缓存', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse(listChampions()));
    championDetailMock.mockResolvedValue(detailResponse());
    compsMock.mockResolvedValue(makeCompsResponse([fitComp()]));
    renderChampionsPage();
    await screen.findByText('阿狸');
    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
    await screen.findByText('欺诈宝珠');

    expect(championDetailMock).toHaveBeenCalledTimes(1);
    expect(championDetailMock).toHaveBeenCalledWith('CH_A', { region: 'global', tier: 'ALL' });
    expect(compsMock).toHaveBeenCalledTimes(1);
    expect(selectValue('段位')).toBe('ALL');
    expect(selectOptions('段位').map((o) => [o.value, o.label])).toEqual([
      ['ALL', '全部段位'], ['CHALLENGER', '王者'], ['GRANDMASTER+', '宗师+'], ['GRANDMASTER', '宗师'],
      ['MASTER+', '大师+'], ['MASTER', '大师'], ['DIAMOND+', '钻石+'], ['DIAMOND', '钻石'],
      ['EMERALD+', '翡翠+'], ['EMERALD', '翡翠'],
    ]);

    chooseOption('段位', '钻石');
    await waitFor(() =>
      expect(championDetailMock).toHaveBeenCalledWith('CH_A', { region: 'global', tier: 'DIAMOND' }),
    );
    await screen.findByText('欺诈宝珠');
    expect(selectValue('段位')).toBe('DIAMOND');
    expect(screen.getByText('段位 钻石 · 区域 全球')).toBeInTheDocument();
    expect(Array.from(containerHeroTags())).toContain('段位 钻石');
    expect(document.body.textContent).not.toContain('段位 DIAMOND');
    expect(document.body.textContent).not.toContain('区域 global');
    expect(championDetailMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });

    // 切回 ALL：命中详情缓存（global|ALL），不再请求详情/阵容
    chooseOption('段位', '全部段位');
    await waitFor(() => expect(selectValue('段位')).toBe('ALL'));
    expect(screen.getByText('段位 全部段位 · 区域 全球')).toBeInTheDocument();
    expect(championDetailMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(1);
  });

  function containerHeroTags(): string[] {
    return Array.from(document.querySelectorAll('.champ-hero-tags .tag')).map((el) => el.textContent ?? '');
  }
});

describe('英雄详情：三态与重试', () => {
  it('详情加载失败：错误框 + toast + 重试只重新请求详情', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse(listChampions()));
    championDetailMock.mockRejectedValueOnce(new Error('详情挂了')).mockResolvedValueOnce(detailResponse());
    compsMock.mockResolvedValue(makeCompsResponse([]));
    const { container } = renderChampionsPage();
    await screen.findByText('阿狸');
    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));

    expect(await screen.findByText('加载英雄详情失败')).toBeInTheDocument();
    expect(screen.getByText('详情挂了')).toBeInTheDocument();
    expect(screen.getByText('加载英雄详情失败：详情挂了')).toBeInTheDocument();
    expect(container.querySelector('.champ-detail')).toBeNull();
    expect(compsMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('欺诈宝珠')).toBeInTheDocument();
    expect(championDetailMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(1);
    // 重试成功后切到顶级「适配阵容」tab，区域正常渲染（空列表）
    fireEvent.click(screen.getByRole('tab', { name: '适配阵容' }));
    expect(screen.getByText('暂无适配阵容')).toBeVisible();
  });

  it('详情响应为空对象/null 时展示“暂无英雄详情”空态', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse(listChampions()));
    championDetailMock.mockResolvedValueOnce(json<ChampionDetailResponse>(null));
    compsMock.mockResolvedValue(makeCompsResponse([]));
    renderChampionsPage();
    await screen.findByText('阿狸');
    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
    expect(await screen.findByText('暂无英雄详情')).toBeInTheDocument();
    expect(screen.getByText('请返回列表重新选择英雄。')).toBeInTheDocument();
  });
});

describe('英雄详情：页面刷新', () => {
  it('详情视图刷新重新请求 detail 与 fit，并更新展示', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse(listChampions()));
    const first = detailResponse();
    const refreshed = detailResponse();
    refreshed.builds = [
      makeBuild({
        itemCount: 300,
        totalChampionCount: 400,
        items: [
          makeBuildItem({ key: 'N1', name: '刷新后的装备' }),
          makeBuildItem({ key: 'N2', name: '刷新装备二' }),
          makeBuildItem({ key: 'N3', name: '刷新装备三' }),
        ],
      }),
    ];
    championDetailMock.mockResolvedValueOnce(first).mockResolvedValueOnce(refreshed);
    compsMock
      .mockResolvedValueOnce(makeCompsResponse([fitComp()]))
      .mockResolvedValueOnce(makeCompsResponse([fitComp({ id: 'fit-2', name: '刷新后的阵容' })]));
    const { box, container } = renderChampionsPage();
    await screen.findByText('阿狸');
    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
    await screen.findByText('法师阵容');
    expect(championDetailMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await box.current!.refreshCurrent();
    });
    expect(championDetailMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(2);
    // 套装 tab 只显示图标：用 alt 验证刷新后的三件套；元信息 1 条
    expect(container.querySelector('#champ-build-rank img[alt="刷新后的装备"]')).not.toBeNull();
    expect(screen.getByText('套装 · 1 条')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '适配阵容' }));
    expect(screen.getByText('刷新后的阵容')).toBeVisible();
    expect(screen.queryByText('法师阵容')).toBeNull();
    expect(screen.queryByText(/刷新失败/)).toBeNull();
    expect(box.current?.status.error).toBeNull();
  });

  it('刷新时适配阵容失败静默：详情成功，仅适配阵容区块显示内联错误，不弹“刷新失败”', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse(listChampions()));
    championDetailMock.mockResolvedValue(detailResponse());
    compsMock
      .mockResolvedValueOnce(makeCompsResponse([fitComp()]))
      .mockRejectedValueOnce(new Error('阵容刷新失败'));
    const { box } = renderChampionsPage();
    await screen.findByText('阿狸');
    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
    await screen.findByRole('tab', { name: '出装排行' });
    fireEvent.click(screen.getByRole('tab', { name: '适配阵容' }));
    await screen.findByText('1 个阵容');

    await act(async () => {
      await box.current!.refreshCurrent();
    });
    expect(championDetailMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('加载阵容列表失败')).toBeVisible();
    expect(screen.getByText('阵容刷新失败')).toBeVisible();
    expect(screen.queryByText('刷新失败：阵容刷新失败')).toBeNull();
    expect(box.current?.status.error).toBeNull();
  });
});
