import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { Comp, CompsResponse } from '../../../types';
import { dataCache } from '../../../lib/dataCache';
import {
  makeChampion,
  makeChampionListResponse,
  makeComp,
  makeCompsResponse,
  makeDetailResponse,
  makeStats,
  makeTrait,
  makeUnit,
} from './fixtures';
import { deferred, renderChampionsPage } from './harness';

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

const ahri = makeChampion({ key: 'CH_A', name: '阿狸', cost: 3, stats: makeStats({ avgPlacement: 3.5 }) });

function makeCompS(): Comp {
  return makeComp({
    id: 'comp-s',
    name: '阵容甲',
    tier: 'S',
    rank: 2,
    cost: 24,
    level: 9,
    isReroll: false,
    units: [
      makeUnit({
        key: 'CH_A',
        name: '阿狸',
        cost: 3,
        star: 2,
        isCore: true,
        role: 'carry',
        items: [{ key: 'I1', name: '无尽之刃', imageUrl: 'https://img.test/i1.png' }],
      }),
      makeUnit({ key: 'CH_G', name: '盖伦', cost: 1, star: 1, isCore: false, role: 'tank', unlock: ['盖伦条件'] }),
    ],
    flexUnits: [
      makeUnit({ key: 'CH_S', name: '索拉卡', cost: 2, star: 1, isCore: false, role: 'other', unlock: ['索拉卡条件'] }),
    ],
    traits: [makeTrait({ key: 'T1', name: '法师', count: 4, style: 'gold' })],
  });
}

function makeCompA(): Comp {
  return makeComp({
    id: 'comp-a',
    name: '阵容乙',
    tier: 'A',
    rank: 1,
    cost: 18,
    level: 8,
    isReroll: true,
    units: [makeUnit({ key: 'CH_X', name: '无关单位', cost: 1 })],
    flexUnits: [
      makeUnit({ key: 'CH_A', name: '阿狸', cost: 3, star: 1, isCore: false, role: 'carry', unlock: ['A 解锁条件'] }),
    ],
    traits: [],
  });
}

const compB = makeComp({
  id: 'comp-b',
  name: '无关阵容',
  tier: 'B',
  units: [makeUnit({ key: 'CH_X', name: '无关单位', cost: 1 })],
  flexUnits: [],
});

function primeListAndDetail(compsResult: Comp[] | Promise<CompsResponse>) {
  championsMock.mockResolvedValue(makeChampionListResponse([ahri]));
  championDetailMock.mockResolvedValue(makeDetailResponse(ahri));
  if (compsResult instanceof Promise) compsMock.mockReturnValue(compsResult);
  else compsMock.mockResolvedValue(makeCompsResponse(compsResult));
}

async function openDetail(container: HTMLElement): Promise<HTMLElement> {
  await screen.findByText('阿狸');
  fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
  await screen.findByText('欺诈宝珠');
  fireEvent.click(screen.getByRole('tab', { name: '适配阵容' }));
  return container.querySelector('#champ-fit-section') as HTMLElement;
}

describe('适配阵容：卡片与展开摘要', () => {
  it('仅展示命中英雄的阵容（按 Tier/rank 排序），命中标签区分核心/主力/灵活位/解锁与费用', async () => {
    primeListAndDetail([makeCompA(), compB, makeCompS()]);
    const { container } = renderChampionsPage();
    const fitSection = await openDetail(container);
    await screen.findByText('阵容甲');

    expect(fitSection.querySelector('.section-meta')).toHaveTextContent('2 个阵容');
    const cards = Array.from(fitSection.querySelectorAll<HTMLElement>('.fit-comp-card'));
    expect(cards.map((card) => card.querySelector('.fit-comp-name')?.textContent)).toEqual(['阵容甲', '阵容乙']);
    expect(cards[0]).toHaveClass('fit-comp-card', 'tier-edge-S');
    expect(cards[1]).toHaveClass('fit-comp-card', 'tier-edge-A');
    expect(cards[0]).toHaveAttribute('role', 'button');
    expect(cards[0]).toHaveAttribute('tabindex', '0');
    expect(cards[0]).toHaveAttribute('aria-expanded', 'false');
    expect(cards[0]).toHaveAttribute('aria-label', '阵容甲，点击展开阵容摘要');
    expect(cards[0]).toHaveAttribute('data-comp-id', 'comp-s');
    expect(cards[0].querySelector('.tier-badge')).toHaveTextContent('S');
    expect(cards[0].querySelector('.tier-badge')).toHaveClass('tier-badge-md', 'tier-s');
    expect(cards[0].querySelector('.fit-comp-caret')).toHaveTextContent('▾');
    expect(cards[0].querySelector('.fit-comp-foot .muted')).toHaveTextContent('点击展开摘要');
    expect(Array.from(cards[0].querySelectorAll('.comp-tags .tag')).map((el) => el.textContent)).toEqual([
      '费用 24',
      '等级 9',
      '运营',
      '#2',
    ]);
    expect(Array.from(cards[0].querySelectorAll('.stat-grid-card .stat-label')).map((el) => el.textContent)).toEqual([
      '平均名次',
      '前四率',
      '吃鸡率',
      '选取率',
      '场次',
    ]);
    expect(Array.from(cards[0].querySelectorAll('.stat-grid-card .stat-value')).map((el) => el.textContent)).toEqual([
      '4.12',
      '52.00%',
      '15.00%',
      '8.00%',
      '1,234',
    ]);

    // 阵容甲命中：主力 + 核心 + 费用
    const hitS = Array.from(cards[0].querySelectorAll('.fit-hit'));
    expect(hitS).toHaveLength(1);
    expect(hitS[0].querySelector('.fit-hit-name')).toHaveTextContent('阿狸');
    expect(Array.from(hitS[0].querySelectorAll('.fit-hit-tags .tag')).map((el) => el.textContent)).toEqual([
      '核心',
      '主力',
      '3 费',
    ]);
    expect(hitS[0]).not.toHaveAttribute('title');
    expect(hitS[0].querySelector('.unit-avatar')).toHaveClass('unit-avatar-sm', 'is-core');

    // 阵容乙命中：灵活位 + 解锁 + 重抽标签
    expect(Array.from(cards[1].querySelectorAll('.comp-tags .tag')).map((el) => el.textContent)).toEqual([
      '费用 18',
      '等级 8',
      '重抽',
      '#1',
    ]);
    const hitA = Array.from(cards[1].querySelectorAll('.fit-hit'));
    expect(hitA).toHaveLength(1);
    expect(hitA[0]).toHaveClass('fit-hit', 'is-unlock');
    expect(hitA[0]).toHaveAttribute(
      'title',
      '阿狸 · 解锁：A 解锁条件\n技能：欺诈宝珠\n造成 （法强加成） 伤害',
    );
    expect(Array.from(hitA[0].querySelectorAll('.fit-hit-tags .tag')).map((el) => el.textContent)).toEqual([
      '灵活位',
      '3 费',
      '解锁',
    ]);
    expect(hitA[0].querySelector('.unit-unlock.is-compact')).toHaveTextContent('解锁：A 解锁条件');
  });

  it('点击展开摘要（羁绊/主力棋子按角色分组/灵活位/装备/解锁），再次点击收起；键盘 Enter/Space 切换', async () => {
    primeListAndDetail([makeCompS(), makeCompA()]);
    const { container } = renderChampionsPage();
    const fitSection = await openDetail(container);
    await screen.findByText('阵容甲');
    const card = fitSection.querySelector<HTMLElement>('.fit-comp-card') as HTMLElement;

    expect(card.querySelector('.fit-comp-extra')).toBeNull();
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-expanded', 'true');
    expect(card).toHaveAttribute('aria-label', '阵容甲，点击收起阵容摘要');
    expect(card).toHaveClass('fit-comp-card', 'is-expanded');
    expect(card.querySelector('.fit-comp-caret')).toHaveTextContent('▴');
    expect(card.querySelector('.fit-comp-foot .muted')).toHaveTextContent('点击收起摘要');

    const extra = card.querySelector('.fit-comp-extra') as HTMLElement;
    expect(extra).not.toBeNull();
    expect(Array.from(extra.querySelectorAll('.fit-extra-title')).map((el) => el.textContent)).toEqual([
      '羁绊',
      '主力棋子 2 个',
      '灵活位 1 个',
    ]);
    expect(extra.querySelector('.trait-list .trait-chip .trait-name')).toHaveTextContent('法师');
    expect(extra.querySelector('.trait-list .trait-chip .trait-count')).toHaveTextContent('4');

    const rolePills = Array.from(extra.querySelectorAll('.role-pill'));
    expect(rolePills.map((el) => el.textContent)).toEqual(['核心输出', '前排坦克']);
    expect(rolePills[0]).toHaveClass('role-pill', 'role-carry');
    expect(rolePills[1]).toHaveClass('role-pill', 'role-tank');

    const unitChips = Array.from(extra.querySelectorAll<HTMLElement>('.fit-unit-chip'));
    expect(unitChips.map((el) => el.querySelector('.fit-unit-name')?.textContent)).toEqual([
      '阿狸',
      '盖伦',
      '索拉卡',
    ]);
    expect(unitChips[0]).toHaveClass('fit-unit-chip', 'is-core');
    expect(unitChips[0].querySelector('.fit-unit-sub')).toHaveTextContent('★★ · 3 费 · 无尽之刃');
    expect(unitChips[0]).toHaveAttribute(
      'title',
      '阿狸 · 核心 · ★★ · 3 费 · 装备：无尽之刃\n技能：欺诈宝珠\n造成 （法强加成） 伤害',
    );
    expect(unitChips[1]).toHaveClass('fit-unit-chip', 'is-unlock');
    expect(unitChips[1].querySelector('.fit-unit-sub')).toHaveTextContent('★ · 1 费');
    expect(unitChips[1].querySelector('.unit-unlock.is-compact')).toHaveTextContent('解锁：盖伦条件');
    expect(unitChips[1]).toHaveAttribute('title', '盖伦 · ★ · 1 费 · 解锁：盖伦条件');
    expect(unitChips[2]).toHaveClass('fit-unit-chip', 'is-unlock');
    expect(unitChips[2].querySelector('.unit-unlock.is-compact')).toHaveTextContent('解锁：索拉卡条件');

    // 再次点击收起
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-expanded', 'false');
    expect(card.querySelector('.fit-comp-extra')).toBeNull();

    // 键盘 Enter / Space 切换，其余键忽略
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(card).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(card, { key: 'a' });
    expect(card).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(card, { key: ' ' });
    expect(card).toHaveAttribute('aria-expanded', 'false');

    // 内部按钮上的键盘事件不触发折叠/展开
    const goButton = within(card).getByRole('button', { name: '在阵容页查看' });
    fireEvent.keyDown(goButton, { key: 'Enter' });
    expect(card).toHaveAttribute('aria-expanded', 'false');
  });

  it('「在阵容页查看」：阻止冒泡不展开卡片，navigate 到 comps 并 toast 搜索提示', async () => {
    primeListAndDetail([makeCompS(), makeCompA()]);
    const { container, box } = renderChampionsPage();
    const fitSection = await openDetail(container);
    await screen.findByText('阵容甲');
    const card = fitSection.querySelector<HTMLElement>('.fit-comp-card') as HTMLElement;
    expect(screen.getByTestId('shell-page')).toHaveTextContent('comps');

    const goButton = within(card).getByRole('button', { name: '在阵容页查看' });
    expect(goButton).toHaveClass('btn', 'btn-xs');
    fireEvent.click(goButton);

    expect(card).toHaveAttribute('aria-expanded', 'false');
    expect(card.querySelector('.fit-comp-extra')).toBeNull();
    expect(screen.getByText('已打开阵容页，可在搜索框输入「阵容甲」查看该阵容')).toBeInTheDocument();
    expect(box.current?.activePage).toBe('comps');
  });
});

describe('适配阵容：三态', () => {
  it('加载中显示“正在加载阵容列表…”且 meta 为“阵容反查”，完成后展示列表', async () => {
    const pending = deferred<CompsResponse>();
    primeListAndDetail(pending.promise);
    const { container } = renderChampionsPage();
    const fitSection = await openDetail(container);
    expect(screen.getByText('正在加载阵容列表…')).toBeInTheDocument();
    expect(fitSection.querySelector('.section-meta')).toHaveTextContent('阵容反查');

    await act(async () => {
      pending.resolve(makeCompsResponse([makeCompS()]));
      await Promise.resolve();
    });
    expect(await screen.findByText('阵容甲')).toBeInTheDocument();
    expect(fitSection.querySelector('.section-meta')).toHaveTextContent('1 个阵容');
  });

  it('加载失败显示内联错误+重试（不弹 toast），重试成功后展示阵容', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse([ahri]));
    championDetailMock.mockResolvedValue(makeDetailResponse(ahri));
    compsMock.mockRejectedValueOnce(new Error('阵容接口挂了')).mockResolvedValueOnce(makeCompsResponse([makeCompS()]));
    const { container } = renderChampionsPage();
    const fitSection = await openDetail(container);
    expect(await screen.findByText('加载阵容列表失败')).toBeInTheDocument();
    expect(screen.getByText('阵容接口挂了')).toBeInTheDocument();
    expect(fitSection.querySelector('.section-meta')).toHaveTextContent('阵容反查');
    expect(fitSection.querySelector('.state-box')).toHaveClass('state-box', 'state-error', 'state-inline');
    expect(screen.queryByText(/加载阵容失败：/)).toBeNull();

    fireEvent.click(within(fitSection).getByRole('button', { name: '重试' }));
    expect(await screen.findByText('阵容甲')).toBeInTheDocument();
    expect(compsMock).toHaveBeenCalledTimes(2);
    expect(fitSection.querySelector('.section-meta')).toHaveTextContent('1 个阵容');
  });

  it('无命中阵容时显示空态与 0 个阵容', async () => {
    primeListAndDetail([compB]);
    const { container } = renderChampionsPage();
    const fitSection = await openDetail(container);
    expect(await screen.findByText('暂无适配阵容')).toBeInTheDocument();
    expect(
      screen.getByText('当前段位 / 时间窗的阵容列表中没有包含该英雄的阵容（含灵活位）。'),
    ).toBeInTheDocument();
    expect(fitSection.querySelector('.section-meta')).toHaveTextContent('0 个阵容');
    expect(fitSection.querySelector('.state-box')).toHaveClass('state-box', 'state-empty', 'state-inline');
  });
});
