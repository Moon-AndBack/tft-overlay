import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  champions as apiChampions,
  comps as apiComps,
  itemDetail as apiItemDetail,
  itemsGuide as apiItemsGuide,
} from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import type { Item, ItemRef } from '../../../types';
import {
  deferred,
  flush,
  makeChampion,
  makeChampionsResponse,
  makeComp,
  makeCompsResponse,
  makeItem,
  makeItemsResponse,
  makeDetailChampion,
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

const SWORD = makeItem({ key: 'SWORD', name: '暴风大剑', imageUrl: 'https://img.test/sword.png' });
const BOW = makeItem({ key: 'BOW', name: '反曲之弓', imageUrl: 'https://img.test/bow.png' });
const ARMOR = makeItem({ key: 'ARMOR', name: '锁子甲', imageUrl: 'https://img.test/armor.png' });
const REF_SWORD: ItemRef = { key: 'SWORD', name: '暴风大剑', imageUrl: SWORD.imageUrl };
const REF_BOW: ItemRef = { key: 'BOW', name: '反曲之弓', imageUrl: BOW.imageUrl };
const REF_ARMOR: ItemRef = { key: 'ARMOR', name: '锁子甲', imageUrl: ARMOR.imageUrl };
const IE = makeItem({
  key: 'IE',
  name: '无尽之刃',
  imageUrl: 'https://img.test/ie.png',
  category: 'core',
  components: [REF_SWORD, REF_SWORD],
});
const GUIN = makeItem({
  key: 'GUIN',
  name: '鬼索的狂暴之刃',
  imageUrl: 'https://img.test/guin.png',
  category: 'core',
  components: [REF_SWORD, REF_BOW],
});
const BLOOD = makeItem({
  key: 'BLOOD',
  name: '饮血剑',
  imageUrl: 'https://img.test/blood.png',
  category: 'core',
  components: [REF_SWORD, REF_ARMOR],
});
const ITEMS: Item[] = [SWORD, BOW, ARMOR, IE, GUIN, BLOOD];

const IE_REF: ItemRef = { key: 'IE', name: '无尽之刃', imageUrl: IE.imageUrl };
const GUIN_REF: ItemRef = { key: 'GUIN', name: '鬼索的狂暴之刃', imageUrl: GUIN.imageUrl };
const AHRI = makeUnit({
  key: 'AHRI',
  name: '阿狸',
  isCore: true,
  star: 2,
  items: [IE_REF, GUIN_REF],
  unlock: ['条件A'],
});
const FLEX_LUX = makeUnit({ key: 'LUX', name: '拉克丝', items: [IE_REF] });
const VIKTOR = makeUnit({ key: 'VIKTOR', name: '维克托', items: [IE_REF] });
const TRISTANA = makeUnit({ key: 'TRISTANA', name: '崔丝塔娜', items: [IE_REF, IE_REF] });
const GAREN = makeUnit({ key: 'GAREN', name: '盖伦', items: [IE_REF] });

const COMPS = [
  makeComp({
    id: 's1',
    name: '阿狸法师',
    tier: 'S',
    rank: 1,
    units: [AHRI],
    stats: { ...makeComp().stats, score: 9.8 },
  }),
  makeComp({
    id: 's2',
    name: '灵活阵',
    tier: 'S',
    rank: 2,
    flexUnits: [FLEX_LUX],
    stats: { ...makeComp().stats, score: 9.2 },
  }),
  makeComp({ id: 'a1', name: '奥术阵', tier: 'A', rank: 1, units: [VIKTOR] }),
  makeComp({ id: 'b1', name: '约德尔阵', tier: 'B', rank: 1, units: [TRISTANA] }),
  makeComp({ id: 'c1', name: '备用阵', tier: 'C', rank: 1, units: [GAREN] }),
];

function setupDefaults() {
  itemsGuideMock.mockResolvedValue(makeItemsResponse(ITEMS));
  compsMock.mockResolvedValue(makeCompsResponse(COMPS));
  championsMock.mockResolvedValue(makeChampionsResponse([makeChampion()]));
  itemDetailMock.mockResolvedValue(makeItemDetailResponse('IE', []));
}

function tile(container: HTMLElement, key: string): HTMLButtonElement {
  const el = container.querySelector<HTMLButtonElement>(`.rec-comp-tile[data-key="${key}"]`);
  if (!el) throw new Error(`未找到散件 ${key}`);
  return el;
}

beforeEach(() => {
  dataCache.clearCache();
  vi.resetAllMocks();
  setupDefaults();
});

describe('A 散件合成', () => {
  it('初始 loading → 渲染头部、散件网格与空态；只请求 itemsGuide + comps', async () => {
    const itemsPending = deferred<ReturnType<typeof makeItemsResponse>>();
    const compsPending = deferred<ReturnType<typeof makeCompsResponse>>();
    itemsGuideMock.mockReturnValueOnce(itemsPending.promise);
    compsMock.mockReturnValueOnce(compsPending.promise);

    const { container } = renderRecommendPage();
    expect(screen.getByRole('tab', { name: '散件合成' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('散件 → 成装：搭配推荐')).toBeInTheDocument();
    expect(container.querySelector('.rec-top .rec-tab-hint')).toHaveTextContent('散件 → 成装：搭配推荐');
    expect(screen.getByText('正在加载装备与阵容数据…')).toBeInTheDocument();
    expect(itemsGuideMock).toHaveBeenCalledTimes(1);
    expect(compsMock).toHaveBeenCalledTimes(1);
    expect(championsMock).not.toHaveBeenCalled();

    await act(async () => {
      itemsPending.resolve(makeItemsResponse(ITEMS));
      compsPending.resolve(makeCompsResponse(COMPS));
      await Promise.all([itemsPending.promise, compsPending.promise]);
    });
    expect(screen.queryByText('正在加载装备与阵容数据…')).toBeNull();
    expect(container.querySelectorAll('.rec-comp-tile')).toHaveLength(3);
    expect(container.querySelector('.rec-comp-tile[data-key="SWORD"]')).toHaveTextContent('暴风大剑');
    expect(screen.getByText('先点选你已有的基础散件')).toBeInTheDocument();
    expect(screen.getByText('你已有的基础散件')).toBeInTheDocument();
  });

  it('点击累计散件：1 件提示、2 件出可合成卡；卡片含配方/推荐文案/适配阵容 Top 4 与更多提示', async () => {
    const { container } = renderRecommendPage();
    await flush();

    fireEvent.click(tile(container, 'SWORD'));
    expect(tile(container, 'SWORD')).toHaveClass('is-active');
    expect(tile(container, 'SWORD')).toHaveAttribute('title', '点击 +1（当前 1 件）：暴风大剑');
    expect(container.querySelector('.rec-comp-count')).toHaveTextContent('×1');
    expect(screen.getByText('已选 1 件散件，还差 1 件即可凑成成装')).toBeInTheDocument();
    expect(container.querySelectorAll('.rec-craft-chip')).toHaveLength(1);
    expect(container.querySelector('.rec-craft-chip-name')).toHaveTextContent('暴风大剑');

    fireEvent.click(tile(container, 'SWORD'));
    expect(container.querySelector('.rec-craft-result-head')).toHaveTextContent('可合成 1 件成装');
    let cards = container.querySelectorAll('.rec-craft-card');
    expect(cards).toHaveLength(1);
    const ieCard = cards[0] as HTMLElement;
    expect(within(ieCard).getByRole('heading', { name: '无尽之刃' })).toBeInTheDocument();
    expect(ieCard.querySelector('.rec-craft-recipe-names')).toHaveTextContent('暴风大剑 + 暴风大剑');
    expect(ieCard.querySelectorAll('.item-mini-icon')).toHaveLength(2);
    expect(ieCard.querySelectorAll('.recipe-plus')).toHaveLength(1);
    expect(ieCard.querySelector('.rec-advice')).toHaveTextContent(
      '推荐做「无尽之刃」（适配 S 级阵容「阿狸法师」的核心 阿狸）',
    );

    const adaptRows = ieCard.querySelectorAll('.rec-adapt-row');
    expect(adaptRows).toHaveLength(4);
    const firstRow = adaptRows[0] as HTMLElement;
    expect(firstRow.querySelector('.rec-adapt-comp-name')).toHaveTextContent('阿狸法师');
    expect(firstRow.querySelector('.rec-adapt-uses')).toHaveTextContent('×1');
    expect(firstRow.querySelector('.tier-badge')).toHaveTextContent('S');
    const firstUnit = firstRow.querySelector('.rec-adapt-unit') as HTMLElement;
    expect(firstUnit).toHaveClass('is-unlock');
    expect(firstUnit.querySelector('.rec-adapt-unit-name')).toHaveTextContent('阿狸');
    expect(firstUnit.querySelector('.rec-adapt-unit-tags')).toHaveTextContent('核心');
    expect(firstUnit.querySelector('.rec-adapt-unit-tags')).toHaveTextContent('★★');
    expect(firstUnit.querySelector('.rec-adapt-unit-tags')).toHaveTextContent('解锁');
    expect(firstUnit.querySelector('.unit-unlock.is-compact')).toHaveTextContent('解锁：条件A');
    expect(firstUnit.querySelector('.rec-adapt-count')).toBeNull();

    const secondRow = adaptRows[1] as HTMLElement;
    expect(secondRow.querySelector('.rec-adapt-unit-tags')).toHaveTextContent('灵活位');
    expect(secondRow.querySelector('.rec-adapt-unit-name')).toHaveTextContent('拉克丝');
    const fourthRow = adaptRows[3] as HTMLElement;
    expect(fourthRow.querySelector('.rec-adapt-unit-tags')).toHaveTextContent('主力');
    expect(fourthRow.querySelector('.rec-adapt-count')).toHaveTextContent('×2');
    expect(ieCard.querySelector('.rec-adapt-more')).toHaveTextContent('另有 1 个阵容使用该装备');

    // 再加反曲之弓 → 可合成 2 件成装（无尽之刃 + 鬼索）
    fireEvent.click(tile(container, 'BOW'));
    expect(container.querySelector('.rec-craft-result-head')).toHaveTextContent('可合成 2 件成装');
    cards = container.querySelectorAll('.rec-craft-card');
    expect(cards).toHaveLength(2);
    const guinCard = cards[1] as HTMLElement;
    expect(guinCard.querySelector('.rec-craft-name')).toHaveTextContent('鬼索的狂暴之刃');
    expect(guinCard.querySelector('.rec-advice')).toHaveTextContent('适配 S 级阵容「阿狸法师」的核心 阿狸');
  });

  it('chips 支持 −1 / 移除 / 清空；组合不匹配时提示暂无可合成', async () => {
    const { container } = renderRecommendPage();
    await flush();

    fireEvent.click(tile(container, 'SWORD'));
    fireEvent.click(tile(container, 'SWORD'));
    fireEvent.click(tile(container, 'BOW'));
    expect(container.querySelectorAll('.rec-craft-card')).toHaveLength(2);
    expect(container.querySelector('.rec-craft-summary-row')).toHaveTextContent('已选散件 3 件');

    fireEvent.click(screen.getByRole('button', { name: '减少 暴风大剑' }));
    expect(container.querySelector('.rec-craft-summary-row')).toHaveTextContent('已选散件 2 件');
    expect(container.querySelectorAll('.rec-craft-card')).toHaveLength(1);
    expect(container.querySelector('.rec-craft-card .rec-craft-name')).toHaveTextContent('鬼索的狂暴之刃');

    fireEvent.click(screen.getByRole('button', { name: '移除 反曲之弓' }));
    expect(container.querySelectorAll('.rec-craft-card')).toHaveLength(0);
    expect(container.querySelector('.rec-craft-summary-row')).toHaveTextContent('已选散件 1 件');
    expect(screen.getByText('已选 1 件散件，还差 1 件即可凑成成装')).toBeInTheDocument();

    // 选 2 件不同但无配方的散件（锁子甲 + 锁子甲）→ 暂无可合成
    fireEvent.click(screen.getByRole('button', { name: '清空' }));
    expect(container.querySelector('.rec-craft-chip')).toBeNull();
    expect(screen.getByText('先点选你已有的基础散件')).toBeInTheDocument();
    fireEvent.click(tile(container, 'ARMOR'));
    fireEvent.click(tile(container, 'ARMOR'));
    expect(screen.getByText('当前散件组合暂无可合成的成装')).toBeInTheDocument();
    expect(screen.getByText('可能缺少配套散件或数量不足，可调整已选散件后再试。')).toBeInTheDocument();
  });

  it('单个散件最多计数 9 件，超出时 toast 警告且计数不变', async () => {
    const { container } = renderRecommendPage();
    await flush();
    for (let i = 0; i < 9; i += 1) fireEvent.click(tile(container, 'ARMOR'));
    expect(tile(container, 'ARMOR').querySelector('.rec-comp-count')).toHaveTextContent('×9');
    fireEvent.click(tile(container, 'ARMOR'));
    expect(tile(container, 'ARMOR').querySelector('.rec-comp-count')).toHaveTextContent('×9');
    expect(await screen.findByText('单个散件最多计数 9 件')).toBeInTheDocument();
  });

  it('适配英雄默认收起不请求 → 点击懒加载（tier=ALL）→ 前 5 行/展开更多/收起；收起再展开不重复请求', async () => {
    dataCache.setChampions(
      'global',
      makeChampionsResponse(
        Array.from({ length: 7 }, (_, i) => makeChampion({ key: `CH${i + 1}`, name: `适配英雄${i + 1}`, cost: ((i % 5) + 1) })),
      ),
    );
    const pending = deferred<ReturnType<typeof makeItemDetailResponse>>();
    itemDetailMock.mockReturnValueOnce(pending.promise);
    const { container } = renderRecommendPage();
    await flush();

    fireEvent.click(tile(container, 'SWORD'));
    fireEvent.click(tile(container, 'SWORD'));
    const ieCard = container.querySelector('.rec-craft-card') as HTMLElement;
    const mcp = ieCard.querySelector('.rec-mcp[data-mcp-key="IE"]') as HTMLElement;
    const toggle = mcp.querySelector('.rec-mcp-toggle') as HTMLButtonElement;
    expect(toggle).toHaveTextContent('适配英雄（op.gg）');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('title', '点击加载 op.gg 适配英雄（Top 5）');
    expect(mcp.querySelector('.rec-mcp-panel')).toBeNull();
    expect(itemDetailMock).not.toHaveBeenCalled();

    fireEvent.click(toggle);
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
    expect(itemDetailMock).toHaveBeenCalledWith('IE', { region: 'global', tier: 'ALL' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(mcp.querySelector('.rec-mcp-toggle')).toHaveClass('is-active');
    expect(mcp.querySelector('.rec-mcp-loading')).toHaveTextContent('正在加载适配英雄…');

    const entries = Array.from({ length: 7 }, (_, i) =>
      makeDetailChampion(`CH${i + 1}`, {
        name: `适配英雄${i + 1}`,
        imageUrl: `https://img.test/hero-${i + 1}.png`,
        top4Rate: 0.5 + i * 0.01,
        winRate: 0.1 + i * 0.01,
        avgPlacement: 4.2 - i * 0.1,
      }),
    );
    await act(async () => {
      pending.resolve(
        makeItemDetailResponse('IE', entries, {
          cache: { fromCache: true, cachedAt: '2026-12-17T08:00:00.000Z' },
        }),
      );
      await pending.promise;
    });
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
    let rows = mcp.querySelectorAll('.rec-mcp-row');
    expect(rows).toHaveLength(5);
    expect(rows[0].querySelector('.rec-mcp-rank')).toHaveTextContent('1');
    expect(rows[0].querySelector('.rec-mcp-name')).toHaveTextContent('适配英雄1');
    const avatar0 = rows[0].querySelector('.rec-mcp-avatar');
    expect(avatar0).toHaveClass('rec-mcp-avatar', 'cost-1');
    expect(avatar0).toHaveAttribute('src', 'https://img.test/hero-1.png');
    expect(rows[0].querySelectorAll('.rec-mcp-stat-value').length).toBe(3);
    expect(mcp.querySelector('.rec-mcp-source')).toHaveTextContent(
      '数据来源：op.gg 装备详情 · meta-trends/item/IE',
    );
    expect(mcp.querySelector('.rec-mcp-source')).not.toHaveTextContent('tft_list_champions_for_item');
    expect(mcp.querySelector('.rec-mcp-cache.is-warn')).toHaveTextContent('离线缓存');
    expect(mcp.querySelector('.rec-mcp-cache.is-warn')).toHaveTextContent('缓存于 2026-12-17');

    let moreBtn = within(mcp).getByRole('button', { name: '展开更多（共 7 名）' });
    fireEvent.click(moreBtn);
    expect(mcp.querySelectorAll('.rec-mcp-row')).toHaveLength(7);
    expect(mcp.querySelectorAll('.rec-mcp-rank')[6]).toHaveTextContent('7');
    moreBtn = within(mcp).getByRole('button', { name: '收起' });
    fireEvent.click(moreBtn);
    expect(mcp.querySelectorAll('.rec-mcp-row')).toHaveLength(5);

    // 收起再展开复用数据，不再请求
    fireEvent.click(mcp.querySelector('.rec-mcp-toggle') as HTMLButtonElement);
    expect(mcp.querySelector('.rec-mcp-panel')).toBeNull();
    fireEvent.click(mcp.querySelector('.rec-mcp-toggle') as HTMLButtonElement);
    expect(mcp.querySelectorAll('.rec-mcp-row')).toHaveLength(5);
    expect(itemDetailMock).toHaveBeenCalledTimes(1);
  });

  it('适配英雄失败显示重试，重试后空数组返回空态与来源行', async () => {
    dataCache.setChampions('global', makeChampionsResponse([makeChampion({ key: 'CH1', name: '阿狸' })]));
    const first = deferred<ReturnType<typeof makeItemDetailResponse>>();
    itemDetailMock.mockReturnValueOnce(first.promise).mockResolvedValueOnce(makeItemDetailResponse('IE', []));
    const { container } = renderRecommendPage();
    await flush();

    fireEvent.click(tile(container, 'SWORD'));
    fireEvent.click(tile(container, 'SWORD'));
    const mcp = container.querySelector('.rec-mcp[data-mcp-key="IE"]') as HTMLElement;
    fireEvent.click(mcp.querySelector('.rec-mcp-toggle') as HTMLButtonElement);
    await act(async () => {
      first.reject(new Error('详情炸了'));
      await first.promise.catch(() => undefined);
    });
    expect(mcp.querySelector('.rec-mcp-error-text')).toHaveTextContent('加载失败：详情炸了');
    const retry = within(mcp).getByRole('button', { name: '重试' });
    fireEvent.click(retry);
    expect(itemDetailMock).toHaveBeenCalledTimes(2);
    await flush();
    expect(mcp.querySelector('.rec-mcp-empty')).toHaveTextContent('暂无该装备的适配英雄数据');
    expect(mcp.querySelectorAll('.rec-mcp-row')).toHaveLength(0);
    expect(mcp.querySelector('.rec-mcp-source')).toHaveTextContent(
      '数据来源：op.gg 装备详情 · meta-trends/item/IE',
    );
    expect(mcp.querySelector('.rec-mcp-source')).toHaveTextContent('更新于 2026-12-17');
    expect(screen.queryByText(/tft_list_champions_for_item/)).toBeNull();
  });

  it('错误态：双数据失败展示原因与 toast，重试重新请求并恢复', async () => {
    itemsGuideMock.mockRejectedValueOnce(new Error('图鉴坏了'));
    compsMock.mockRejectedValueOnce(new Error('阵容坏了'));
    const { container } = renderRecommendPage();
    await flush();

    expect(screen.getByText('加载搭配推荐数据失败')).toBeInTheDocument();
    expect(screen.getByText('装备图鉴：图鉴坏了；阵容列表：阵容坏了')).toBeInTheDocument();
    expect(screen.getByText('加载装备图鉴失败：图鉴坏了')).toBeInTheDocument();
    expect(screen.getByText('加载阵容列表失败：阵容坏了')).toBeInTheDocument();

    itemsGuideMock.mockResolvedValueOnce(makeItemsResponse(ITEMS));
    compsMock.mockResolvedValueOnce(makeCompsResponse(COMPS));
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(screen.getByText('正在加载装备与阵容数据…')).toBeInTheDocument();
    await flush();
    expect(itemsGuideMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(container.querySelectorAll('.rec-comp-tile')).toHaveLength(3);
  });

  it('空态：装备图鉴为空时提示重新加载；重试按钮重新请求', async () => {
    itemsGuideMock.mockResolvedValueOnce(makeItemsResponse([], []));
    const { container } = renderRecommendPage();
    await flush();

    expect(screen.getByText('暂无装备数据')).toBeInTheDocument();
    expect(screen.getByText('装备图鉴为空，无法计算搭配推荐。')).toBeInTheDocument();
    itemsGuideMock.mockResolvedValueOnce(makeItemsResponse(ITEMS));
    compsMock.mockResolvedValueOnce(makeCompsResponse(COMPS));
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));
    await flush();
    expect(itemsGuideMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(container.querySelectorAll('.rec-comp-tile')).toHaveLength(3);
  });
});
