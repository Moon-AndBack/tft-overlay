import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  champions as apiChampions,
  comps as apiComps,
  itemDetail as apiItemDetail,
  itemsGuide as apiItemsGuide,
} from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import type { Champion, Comp, ItemRef } from '../../../types';
import {
  deferred,
  flush,
  makeChampion,
  makeChampionsResponse,
  makeComp,
  makeCompsResponse,
  makeItem,
  makeItemsResponse,
  makeItemDetailResponse,
  makeUnit,
  renderRecommendPage,
} from './fixtures';

vi.mock('../../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api')>();
  return {
    ...actual,
    itemsGuide: vi.fn(),
    comps: vi.fn(),
    champions: vi.fn(),
    itemDetail: vi.fn(),
  };
});

const itemsGuideMock = vi.mocked(apiItemsGuide);
const compsMock = vi.mocked(apiComps);
const championsMock = vi.mocked(apiChampions);
const itemDetailMock = vi.mocked(apiItemDetail);

const IE_REF: ItemRef = { key: 'IE', name: '无尽之刃', imageUrl: 'https://img.test/ie.png' };
const GUIN_REF: ItemRef = { key: 'GUIN', name: '鬼索的狂暴之刃', imageUrl: 'https://img.test/guin.png' };

const AHRI = makeChampion({ key: 'CH1', name: '阿狸', cost: 3, unlock: ['条件A'] });
const GAREN = makeChampion({
  key: 'CH2',
  name: '盖伦',
  cost: 1,
  imageUrl: 'https://img.test/garen.png',
  traits: [{ key: 'T2', name: '战士', imageUrl: 'https://img.test/t2.png' }],
});
const LUX = makeChampion({
  key: 'CH3',
  name: '拉克丝',
  cost: 2,
  imageUrl: 'https://img.test/lux.png',
  unlock: [],
  traits: [{ key: 'T1', name: '法师', imageUrl: 'https://img.test/t1.png' }],
});
const CHAMPS: Champion[] = [AHRI, GAREN, LUX];

const AHRI_CORE = makeUnit({
  key: 'CH1',
  name: '阿狸',
  isCore: true,
  star: 2,
  items: [IE_REF, GUIN_REF],
  unlock: ['条件A'],
});
const AHRI_FLEX = makeUnit({
  key: 'CH1',
  name: '阿狸',
  isCore: false,
  star: 1,
  items: [],
  unlock: ['条件B'],
});
const LUX_FLEX = makeUnit({ key: 'CH3', name: '拉克丝', isCore: false, items: [IE_REF] });
const GAREN_MISS = makeUnit({ key: 'CH2', name: '盖伦', isCore: false, items: [] });

const BEST_COMP = makeComp({
  id: 'best',
  name: '满配阿狸阵',
  tier: 'D',
  rank: 99,
  units: [AHRI_CORE],
  traits: [
    {
      key: 'TR1',
      name: '法师',
      imageUrl: 'https://img.test/t1.png',
      count: 2,
      style: 'gold',
      description: '',
      levels: [],
    },
  ],
});

function genericComp(i: number): Comp {
  return makeComp({
    id: `g${i}`,
    name: `常规阵${i}`,
    tier: 'A',
    rank: i,
    units: [AHRI_CORE, makeUnit({ key: `FILL${i}`, name: `填充${i}`, isCore: false, items: [] })],
    traits: [],
  });
}

const GENERICS = Array.from({ length: 8 }, (_, i) => genericComp(i + 1));
const FLEX_COMP = makeComp({
  id: 'flex',
  name: '灵活双姝阵',
  tier: 'B',
  rank: 5,
  units: [GAREN_MISS],
  flexUnits: [AHRI_FLEX, LUX_FLEX],
  traits: [
    {
      key: 'TR2',
      name: '灵活',
      imageUrl: 'https://img.test/t2.png',
      count: 2,
      style: 'silver',
      description: '',
      levels: [],
    },
  ],
});
const MATCH_COMPS = [BEST_COMP, ...GENERICS, FLEX_COMP];

function setupDefaults() {
  itemsGuideMock.mockResolvedValue(makeItemsResponse([makeItem()]));
  compsMock.mockResolvedValue(makeCompsResponse(MATCH_COMPS));
  championsMock.mockResolvedValue(makeChampionsResponse(CHAMPS));
  itemDetailMock.mockResolvedValue(makeItemDetailResponse('IE', []));
}

function heroButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('.rec-hero-pick'));
}

function cardNames(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.rec-match-card .rec-match-name')).map(
    (el) => el.textContent ?? '',
  );
}

function cardByName(container: HTMLElement, name: string): HTMLElement {
  const card = Array.from(container.querySelectorAll<HTMLElement>('.rec-match-card')).find(
    (el) => el.querySelector('.rec-match-name')?.textContent === name,
  );
  if (!card) throw new Error(`未找到阵容卡片：${name}`);
  return card;
}

async function selectAhriAndLux(container: HTMLElement): Promise<void> {
  const buttons = heroButtons(container);
  fireEvent.click(buttons[0]);
  fireEvent.click(buttons[2]);
  await flush(2);
}

beforeEach(() => {
  dataCache.clearCache();
  vi.resetAllMocks();
  setupDefaults();
});

describe('C 阵容匹配', () => {
  it('初始 match 子标签并行加载英雄与阵容，展示未选状态与权重说明', async () => {
    const champsPending = deferred<ReturnType<typeof makeChampionsResponse>>();
    const compsPending = deferred<ReturnType<typeof makeCompsResponse>>();
    championsMock.mockReturnValueOnce(champsPending.promise);
    compsMock.mockReturnValueOnce(compsPending.promise);
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });

    expect(screen.getByRole('tab', { name: '阵容匹配' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('按已有英雄匹配阵容')).toBeInTheDocument();
    expect(screen.getByText('正在加载英雄与阵容数据…')).toBeInTheDocument();
    expect(championsMock).toHaveBeenCalledWith({ region: 'global' });
    expect(compsMock).toHaveBeenCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(itemsGuideMock).not.toHaveBeenCalled();

    await act(async () => {
      champsPending.resolve(makeChampionsResponse(CHAMPS));
      compsPending.resolve(makeCompsResponse(MATCH_COMPS));
      await Promise.all([champsPending.promise, compsPending.promise]);
    });
    expect(screen.queryByText('正在加载英雄与阵容数据…')).toBeNull();
    expect(heroButtons(container)).toHaveLength(3);
    expect(screen.getByText('勾选你已有的英雄')).toBeInTheDocument();
    expect(screen.getByText('已选 0 个')).toBeInTheDocument();
    expect(container.querySelector('.rec-chosen-empty')).toHaveTextContent(
      '尚未选择英雄。点击上方英雄即可加入，实时计算阵容匹配度。',
    );
    expect(screen.getByText('选择你已有的英雄来匹配阵容')).toBeInTheDocument();
    expect(
      screen.getByText(
        '匹配度按单位权重计算：核心单位 2 分、其他主力 1 分、灵活位 0.5 分；命中权重 ÷ 总权重即为匹配度，按匹配度排序展示 Top 10。',
      ),
    ).toBeInTheDocument();
    expect(container.querySelectorAll('.rec-match-card')).toHaveLength(0);
  });

  it('HeroPicker 搜索过滤（即时）与清空；勾选/移除/清空已选并实时重排匹配结果', async () => {
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();

    const input = screen.getByRole('searchbox', { name: '搜索英雄' });
    expect(input).toHaveAttribute('id', 'rec-match-search');
    fireEvent.change(input, { target: { value: '法师' } });
    expect(heroButtons(container).map((b) => b.querySelector('.rec-hero-pick-name')?.textContent)).toEqual([
      '阿狸',
      '拉克丝',
    ]);
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(heroButtons(container)).toHaveLength(0);
    expect(container.querySelector('.rec-picker-empty')).toHaveTextContent('没有匹配的英雄，试试其他关键词。');
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(heroButtons(container)).toHaveLength(3);

    // 只选阿狸：best(1) → 8 个常规阵(2/3) → flex(1/4)
    fireEvent.click(heroButtons(container)[0]);
    expect(heroButtons(container)[0]).toHaveClass('is-selected');
    expect(heroButtons(container)[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('已选 1 个')).toBeInTheDocument();
    expect(screen.queryByText('尚未选择英雄。点击上方英雄即可加入，实时计算阵容匹配度。')).toBeNull();
    const chips = container.querySelectorAll('.rec-chosen-chip');
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveAttribute('title', '阿狸 · 解锁：条件A');
    expect(chips[0].querySelector('.item-icon')).toHaveClass('item-icon', 'cost-3');
    expect(chips[0].querySelector('.rec-chosen-name')).toHaveTextContent('阿狸');
    expect(cardNames(container)).toEqual(['满配阿狸阵', ...GENERICS.map((_, i) => `常规阵${i + 1}`), '灵活双姝阵']);

    // 再选拉克丝：flex 的命中权重/匹配度由 0.5/2=25% 升到 1/2=50%，8 个常规阵仍以 67% 排在前面
    expect(cardByName(container, '灵活双姝阵').querySelector('.rec-match-score strong')).toHaveTextContent('25%');
    fireEvent.click(heroButtons(container)[2]);
    expect(heroButtons(container)[2]).toHaveClass('is-selected');
    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(2);
    expect(screen.getByText('已选 2 个')).toBeInTheDocument();
    expect(container.querySelector('.list-summary')).toHaveTextContent('命中 10 个阵容 · 按匹配度排序 Top 10');
    expect(cardNames(container)).toEqual(['满配阿狸阵', ...GENERICS.map((_, i) => `常规阵${i + 1}`), '灵活双姝阵']);

    // best 卡：100%、权重 2/2、核心 1/1、roster 命中核心
    const best = cardByName(container, '满配阿狸阵');
    expect(best).toHaveClass('tier-edge-D');
    expect(best).toHaveAttribute('role', 'button');
    expect(best).toHaveAttribute('tabindex', '0');
    expect(best).toHaveAttribute('aria-expanded', 'false');
    expect(best).toHaveAttribute('aria-label', '满配阿狸阵，匹配度 100%，点击展开阵容摘要');
    expect(best.querySelector('.rec-match-score strong')).toHaveTextContent('100%');
    expect(best.querySelector('.rec-match-sub')).toHaveTextContent('命中 2/2 权重 · 核心 1/1 · 单位 1/1');
    expect(best.querySelectorAll('.stat-grid-card .stat-tile')).toHaveLength(5);
    expect(best.querySelector('.rec-match-bar-fill')).toHaveStyle({ '--bar-pct': '100.0%' });
    const bestRoster = best.querySelector('.rec-roster-unit') as HTMLElement;
    expect(bestRoster).toHaveClass('is-hit', 'is-core');
    expect(bestRoster).toHaveAttribute('title', '阿狸 · 核心 · 已拥有（命中） · 权重 2 · 解锁：条件A');
    expect(bestRoster.querySelector('.rec-roster-flag')).toHaveTextContent('✓');
    expect(bestRoster.querySelector('.unit-avatar')).toHaveClass('is-core', 'is-unlock');
    expect(bestRoster.querySelector('.rec-roster-name')).toHaveTextContent('阿狸');

    // 常规阵 1：67%、命中 2/3、缺失单位「缺」
    const g1 = cardByName(container, '常规阵1');
    expect(g1.querySelector('.rec-match-score strong')).toHaveTextContent('67%');
    expect(g1.querySelector('.rec-match-sub')).toHaveTextContent('命中 2/3 权重 · 核心 1/1 · 单位 1/2');
    const missing = g1.querySelector('.rec-roster-unit.is-missing') as HTMLElement;
    expect(missing).toHaveAttribute('title', '填充1 · 缺少 · 权重 1');
    expect(missing.querySelector('.rec-roster-flag')).toHaveTextContent('缺');

    // flex 卡：50%、核心 0/0、roster 灵活位
    const flexCard = cardByName(container, '灵活双姝阵');
    expect(flexCard.querySelector('.rec-match-score strong')).toHaveTextContent('50%');
    expect(flexCard.querySelector('.rec-match-sub')).toHaveTextContent('命中 1/2 权重 · 核心 0/0 · 单位 2/3');
    const flexUnits = flexCard.querySelectorAll('.rec-roster-unit.is-flex');
    expect(flexUnits).toHaveLength(2);
    expect(flexUnits[0]).toHaveClass('is-hit');
    expect(flexUnits[0]).toHaveAttribute('title', '阿狸 · 灵活位 · 已拥有（命中） · 权重 0.5 · 解锁：条件B');
    expect(flexUnits[1]).toHaveAttribute('title', '拉克丝 · 灵活位 · 已拥有（命中） · 权重 0.5');

    // 移除阿狸（只选拉克丝）：仅 flex 阵命中 1 个灵活位（0.25 → 25%），其余阵容被过滤
    fireEvent.click(screen.getByRole('button', { name: '移除 阿狸' }));
    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(1);
    expect(container.querySelector('.rec-chosen-name')).toHaveTextContent('拉克丝');
    expect(cardNames(container)).toEqual(['灵活双姝阵']);
    const onlyFlex = cardByName(container, '灵活双姝阵');
    expect(onlyFlex.querySelector('.rec-match-score strong')).toHaveTextContent('25%');
    expect(onlyFlex.querySelector('.rec-match-sub')).toHaveTextContent('命中 0.5/2 权重 · 核心 0/0 · 单位 1/3');

    // 清空已选
    fireEvent.click(screen.getByRole('button', { name: '清空已选' }));
    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(0);
    expect(screen.getByText('已选 0 个')).toBeInTheDocument();
    expect(screen.getByText('选择你已有的英雄来匹配阵容')).toBeInTheDocument();
    expect(heroButtons(container).every((b) => !b.classList.contains('is-selected'))).toBe(true);
  });

  it('点击/Enter/Space 展开与收起单个阵容摘要（羁绊/主力/灵活位/装备/解锁）', async () => {
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();
    await selectAhriAndLux(container);

    const flexCard = cardByName(container, '灵活双姝阵');
    expect(flexCard).not.toHaveClass('is-expanded');
    expect(flexCard.querySelector('.rec-match-extra')).toBeNull();
    expect(flexCard.querySelector('.rec-match-foot .muted')).toHaveTextContent('点击展开阵容摘要');

    fireEvent.click(flexCard);
    expect(flexCard).toHaveClass('is-expanded');
    expect(flexCard).toHaveAttribute('aria-expanded', 'true');
    expect(flexCard).toHaveAttribute('aria-label', '灵活双姝阵，匹配度 50%，点击收起阵容摘要');
    expect(flexCard.querySelector('.rec-match-foot .muted')).toHaveTextContent('点击收起阵容摘要');
    const extra = flexCard.querySelector('.rec-match-extra') as HTMLElement;
    expect(extra).toHaveTextContent('主力棋子 · 1 个');
    expect(extra).toHaveTextContent('灵活位 · 2 个');
    expect(extra.querySelector('.rec-summary-traits')).toHaveTextContent('灵活');
    const mainUnit = extra.querySelector('.rec-summary-unit') as HTMLElement;
    expect(mainUnit.querySelector('.rec-summary-unit-name')).toHaveTextContent('盖伦');
    expect(mainUnit.querySelector('.rec-summary-unit-name')).toHaveTextContent('★★');
    expect(mainUnit.querySelector('.rec-summary-items.muted')).toHaveTextContent('无推荐装备');

    const summaryUnits = extra.querySelectorAll('.rec-summary-unit');
    expect(summaryUnits).toHaveLength(3);
    const flexSummary = summaryUnits[1] as HTMLElement;
    expect(flexSummary).toHaveClass('is-unlock');
    expect(flexSummary.querySelector('.unit-unlock.is-compact')).toHaveTextContent('解锁：条件B');
    expect(flexSummary.querySelector('.rec-summary-items')).toHaveTextContent('无推荐装备');
    const luxSummary = summaryUnits[2] as HTMLElement;
    expect(luxSummary.querySelector('.rec-summary-unit-name')).toHaveTextContent('拉克丝');
    expect(luxSummary.querySelector('.rec-summary-star')).toHaveTextContent('★');
    expect(luxSummary.querySelector('.rec-summary-item')).toHaveTextContent('无尽之刃');
    expect(luxSummary.querySelector('.rec-summary-item img')).toHaveAttribute('src', IE_REF.imageUrl);

    // Enter 收起
    fireEvent.keyDown(flexCard, { key: 'Enter' });
    expect(flexCard).toHaveAttribute('aria-expanded', 'false');
    expect(flexCard.querySelector('.rec-match-extra')).toBeNull();
    // Space 再次展开
    fireEvent.keyDown(flexCard, { key: ' ' });
    expect(flexCard).toHaveAttribute('aria-expanded', 'true');

    // 点击另一张卡切换展开目标（同时仅一张展开）
    const g1 = cardByName(container, '常规阵1');
    fireEvent.click(g1);
    expect(g1).toHaveAttribute('aria-expanded', 'true');
    expect(flexCard).toHaveAttribute('aria-expanded', 'false');
    expect(flexCard.querySelector('.rec-match-extra')).toBeNull();
    const g1Extra = g1.querySelector('.rec-match-extra') as HTMLElement;
    expect(g1Extra).toHaveTextContent('主力棋子 · 2 个');

    // 卡片内按钮的 Enter 不应触发卡片展开切换
    const goBtn = within(g1).getByRole('button', { name: '在阵容页查看' });
    fireEvent.keyDown(goBtn, { key: 'Enter' });
    expect(g1).toHaveAttribute('aria-expanded', 'true');
  });

  it('「在阵容页查看」跳转 comps 并 toast 搜索提示，不触发展开；清空已选同时收起', async () => {
    const { container, shellBox } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();
    await selectAhriAndLux(container);
    const flexCard = cardByName(container, '灵活双姝阵');
    fireEvent.click(flexCard);
    expect(flexCard).toHaveAttribute('aria-expanded', 'true');

    // 先把 activePage 设为非 comps，便于断言 navigate('comps')
    await act(async () => {
      shellBox.current?.navigate('items');
    });
    expect(shellBox.current?.activePage).toBe('items');

    const g1 = cardByName(container, '常规阵1');
    const goBtn = within(g1).getByRole('button', { name: '在阵容页查看' });
    fireEvent.click(goBtn);
    expect(shellBox.current?.activePage).toBe('comps');
    expect(await screen.findByText('已打开阵容页，可在搜索框输入「常规阵1」查看该阵容')).toBeInTheDocument();
    expect(g1).toHaveAttribute('aria-expanded', 'false');
    expect(flexCard).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: '清空已选' }));
    expect(container.querySelectorAll('.rec-match-card')).toHaveLength(0);
    expect(screen.getByText('选择你已有的英雄来匹配阵容')).toBeInTheDocument();
    // 重新勾选后展开状态已随清空重置
    fireEvent.click(heroButtons(container)[0]);
    expect(cardByName(container, '满配阿狸阵')).toHaveAttribute('aria-expanded', 'false');
    expect(cardByName(container, '灵活双姝阵')).toHaveAttribute('aria-expanded', 'false');
  });

  it('错误态：英雄/阵容加载失败展示原因与 toast，重试恢复', async () => {
    championsMock.mockRejectedValueOnce(new Error('英雄坏了'));
    compsMock.mockRejectedValueOnce(new Error('阵容坏了'));
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();

    expect(screen.getByText('加载匹配数据失败')).toBeInTheDocument();
    expect(screen.getByText('英雄列表：英雄坏了；阵容列表：阵容坏了')).toBeInTheDocument();
    expect(screen.getByText('加载英雄列表失败：英雄坏了')).toBeInTheDocument();
    expect(screen.getByText('加载阵容列表失败：阵容坏了')).toBeInTheDocument();

    championsMock.mockResolvedValueOnce(makeChampionsResponse(CHAMPS));
    compsMock.mockResolvedValueOnce(makeCompsResponse(MATCH_COMPS));
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(screen.getByText('正在加载英雄与阵容数据…')).toBeInTheDocument();
    await flush();
    expect(championsMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(heroButtons(container)).toHaveLength(3);
  });

  it('空态：英雄为空 / 阵容为空 / 无匹配阵容', async () => {
    championsMock.mockResolvedValueOnce(makeChampionsResponse([]));
    const first = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();
    expect(screen.getByText('暂无英雄数据')).toBeInTheDocument();
    expect(screen.getByText('op.gg 未返回英雄列表。')).toBeInTheDocument();
    championsMock.mockResolvedValueOnce(makeChampionsResponse(CHAMPS));
    compsMock.mockResolvedValueOnce(makeCompsResponse([]));
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));
    await flush();
    expect(screen.getByText('暂无阵容数据')).toBeInTheDocument();
    expect(screen.getByText('当前段位 / 时间窗下没有阵容，无法计算匹配度。')).toBeInTheDocument();
    compsMock.mockResolvedValueOnce(makeCompsResponse([makeComp({ id: 'other', name: '无关阵', units: [makeUnit({ key: 'NOPE', name: '别人' })] })]));
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));
    await flush();
    expect(first.container.querySelectorAll('.rec-hero-pick')).toHaveLength(3);
    fireEvent.click(heroButtons(first.container)[0]);
    expect(screen.getByText('没有匹配的阵容')).toBeInTheDocument();
    expect(
      screen.getByText('当前阵容列表中没有包含已选英雄的阵容，试试取消部分英雄或稍后刷新。'),
    ).toBeInTheDocument();
  });
});
