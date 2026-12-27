import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comp, FavoritesResponse } from '../../../types';
import * as api from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { makeComp, makeEntry, makeStats, makeTrait, makeUnit } from './fixtures';
import { deferred, flush, renderFavoritesPage, toastTexts } from './harness';

vi.mock('../../../api', () => ({
  favoritesList: vi.fn(),
  favoritesSave: vi.fn(),
  favoritesRemove: vi.fn(),
  compDetail: vi.fn(),
  champions: vi.fn(),
}));

const favoritesListMock = vi.mocked(api.favoritesList);
const championsMock = vi.mocked(api.champions);

function compareComp(id: string, name: string, extra: Partial<Comp> = {}): Comp {
  return makeComp({
    id,
    name,
    tier: 'A',
    stats: makeStats({ avgPlacement: 4.12, top4Rate: 0.52, winRate: 0.15, pickRate: 0.08, count: 1234 }),
    cost: 24,
    level: 9,
    isReroll: false,
    units: [makeUnit({ key: 'U1', name: '共同英雄' })],
    flexUnits: [],
    traits: [],
    ...extra,
  });
}

function threeWayComps(): Comp[] {
  const a = compareComp('a', '阵容A', {
    tier: 'S',
    stats: makeStats({ avgPlacement: 3.2, top4Rate: 0.6, winRate: 0.2, pickRate: 0.1, count: 2000 }),
    cost: 30,
    level: 9,
    traits: [
      makeTrait({ key: 'SHARED', name: '核心羁绊', count: 4 }),
      makeTrait({ key: 'AB', name: '甲乙羁绊', count: 2 }),
      makeTrait({ key: 'ONLY_A', name: '甲独有', count: 1 }),
    ],
    units: [
      makeUnit({ key: 'U1', name: '共同英雄' }),
      makeUnit({ key: 'U2', name: '甲英雄' }),
      ...Array.from({ length: 10 }, (_, index) =>
        makeUnit({ key: `AX${index}`, name: `甲额外${index}` }),
      ),
    ],
  });
  const b = compareComp('b', '阵容B', {
    tier: 'B',
    stats: makeStats({ avgPlacement: 4.5, top4Rate: 0.48, winRate: 0.12, pickRate: 0.06, count: 900 }),
    cost: 18,
    level: 8,
    isReroll: true,
    traits: [
      makeTrait({ key: 'SHARED', name: '核心羁绊', count: 6 }),
      makeTrait({ key: 'AB', name: '甲乙羁绊', count: 4 }),
      makeTrait({ key: 'ONLY_B', name: '乙独有', count: 1 }),
    ],
    units: [makeUnit({ key: 'U1', name: '共同英雄' }), makeUnit({ key: 'U2', name: '甲英雄' })],
  });
  const c = compareComp('c', '阵容C', {
    tier: 'C',
    stats: makeStats({ avgPlacement: 4.8, top4Rate: 0.4, winRate: 0.09, pickRate: 0.04, count: 500 }),
    cost: 12,
    level: null,
    traits: [
      makeTrait({ key: 'SHARED', name: '核心羁绊', count: 2 }),
      makeTrait({ key: 'ONLY_C', name: '丙独有', count: 1 }),
    ],
    units: [makeUnit({ key: 'U1', name: '共同英雄' }), makeUnit({ key: 'U3', name: '丙英雄' })],
  });
  const d = compareComp('d', '阵容D');
  return [a, b, c, d];
}

function pickButton(container: HTMLElement, id: string): HTMLButtonElement {
  const el = container.querySelector<HTMLButtonElement>(
    `.compare-candidates .compare-pick[data-comp-id="${id}"]`,
  );
  if (!el) throw new Error(`未找到候选按钮 ${id}`);
  return el;
}

beforeEach(() => {
  vi.clearAllMocks();
  dataCache.clearCache();
  championsMock.mockResolvedValue({
    champions: [],
    meta: { patch: '19.2', version: '19.2', region: 'global', updatedAt: '2026-12-17T00:00:00.000Z' },
    cache: { fromCache: false, cachedAt: null },
  });
});

describe('对比视图：进入与默认选择', () => {
  it('路由参数 { view: "compare" } 直接显示对比视图：默认选前 3 并渲染完整对比表', async () => {
    const [a, b, c, d] = threeWayComps();
    const pending = deferred<FavoritesResponse>();
    favoritesListMock.mockReturnValueOnce(pending.promise);

    const { container } = renderFavoritesPage({ params: { view: 'compare' } });
    expect(screen.getByRole('tab', { name: /大数据收藏/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /我的创建/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('正在读取收藏…')).toBeInTheDocument();

    await act(async () => {
      pending.resolve({ favorites: [makeEntry(a), makeEntry(b), makeEntry(c), makeEntry(d)] });
    });
    await flush();

    expect(container.querySelector('.page.favorites-page.compare-page')).not.toBeNull();
    expect(container.querySelectorAll('.compare-pick')).toHaveLength(4);
    const header = container.querySelector('.compare-picker-head');
    expect(header).toHaveTextContent('选择要对比的阵容');
    expect(header).toHaveTextContent('已选 3 / 3');

    // 默认选择前 3 个候选（候选顺序 = 收藏顺序）
    expect(Array.from(container.querySelectorAll('.compare-pick')).map((el) => el.getAttribute('data-comp-id'))).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(pickButton(container, 'a').querySelector('.pick-order')).toHaveTextContent('1');
    expect(pickButton(container, 'b').querySelector('.pick-order')).toHaveTextContent('2');
    expect(pickButton(container, 'c').querySelector('.pick-order')).toHaveTextContent('3');
    expect(pickButton(container, 'd').querySelector('.pick-order')).toHaveTextContent('+');
    expect(pickButton(container, 'a')).toHaveAttribute('aria-pressed', 'true');
    expect(pickButton(container, 'd')).toHaveAttribute('aria-pressed', 'false');
    expect(pickButton(container, 'a').querySelector('.pick-src')).toBeNull();

    // 表头：名称 + × 移出对比按钮
    const cols = Array.from(container.querySelectorAll('.compare-table thead .cmp-col-name')).map(
      (el) => el.textContent,
    );
    expect(cols).toEqual(['阵容A', '阵容B', '阵容C']);
    const removeButtons = screen.getAllByRole('button', { name: '移出对比' });
    expect(removeButtons).toHaveLength(3);
    expect(removeButtons[0]).toHaveTextContent('×');

    // 数值行：Tier + 8 行
    const rowLabels = Array.from(container.querySelectorAll('.compare-table tbody th[scope="row"]')).map(
      (el) => el.textContent,
    );
    expect(rowLabels).toEqual([
      'Tier',
      '平均名次',
      '前四率',
      '吃鸡率',
      '选取率',
      '场次',
      '费用',
      '等级',
      '类型',
      '共同羁绊',
      '独有羁绊',
      '主力英雄',
    ]);
    const rowValues = (label: string): string[] => {
      const row = Array.from(container.querySelectorAll('.compare-table tbody tr')).find(
        (tr) => tr.querySelector('th[scope="row"]')?.textContent === label,
      );
      return Array.from(row?.querySelectorAll('td') ?? []).map((td) => td.textContent ?? '');
    };
    expect(rowValues('平均名次')).toEqual(['3.20', '4.50', '4.80']);
    expect(rowValues('前四率')).toEqual(['60.00%', '48.00%', '40.00%']);
    expect(rowValues('费用')).toEqual(['30', '18', '12']);
    expect(rowValues('等级')).toEqual(['9', '8', '—']);
    expect(rowValues('类型')).toEqual(['运营', '重抽', '运营']);

    // 共同羁绊：计数不同显示 4/6/2
    const commonCell = container.querySelector('.cmp-common-cell');
    expect(commonCell?.querySelectorAll('.trait-chip')).toHaveLength(1);
    expect(commonCell?.querySelector('.trait-chip')).toHaveTextContent('核心羁绊4/6/2');
    expect(commonCell?.textContent).not.toContain('无共同羁绊');

    // 独有羁绊 + 部分共有（甲乙羁绊在 A/B 为部分共有，C 无）
    const traitCells = Array.from(container.querySelectorAll('.cmp-trait-cell'));
    expect(traitCells).toHaveLength(3);
    expect(traitCells[0].textContent).toContain('甲独有');
    expect(traitCells[0].textContent).toContain('部分共有');
    expect(traitCells[0].textContent).toContain('甲乙羁绊');
    expect(traitCells[1].textContent).toContain('乙独有');
    expect(traitCells[1].textContent).toContain('甲乙羁绊');
    expect(traitCells[2].textContent).toContain('丙独有');
    expect(traitCells[2].textContent).not.toContain('部分共有');
    expect(traitCells[2].textContent).not.toContain('甲乙羁绊');

    // 共同主力：仅 U1 蓝圈；A 列前 10 +2
    const heroCells = Array.from(container.querySelectorAll('.compare-table tbody tr:last-child td'));
    expect(heroCells).toHaveLength(3);
    expect(heroCells[0].querySelectorAll('.unit-avatar')).toHaveLength(10);
    expect(heroCells[0].querySelector('.unit-more')).toHaveTextContent('+2');
    expect(heroCells[0].querySelector('.cmp-hero-count')).toHaveTextContent('12 个英雄');
    heroCells.forEach((cell) => {
      const shared = Array.from(cell.querySelectorAll('.unit-avatar.is-shared'));
      expect(shared).toHaveLength(1);
      expect(shared[0]).toHaveAttribute('title', expect.stringContaining('共同英雄'));
    });
    expect(heroCells[0].querySelectorAll('.unit-avatar.is-shared')[0].getAttribute('title')).not.toContain('甲英雄');
    expect(container.querySelector('.cmp-legend')).toHaveTextContent('蓝圈 = 共同主力');
    expect(toastTexts()).toEqual([]);
  });

  it('对比篮带入：候选 = 收藏在前 + 纯对比篮追加；首次优先选对比篮中的有效项', async () => {
    const [a, b, c, d] = threeWayComps();
    const basketOnly = compareComp('x', '对比篮阵容', { tier: 'S', units: [makeUnit({ key: 'U9', name: '篮英雄' })] });
    favoritesListMock.mockResolvedValueOnce({
      favorites: [makeEntry(a), makeEntry(b), makeEntry(c), makeEntry(d)],
    });

    const { container, probes } = renderFavoritesPage({
      params: { view: 'compare' },
      seedBasket: [basketOnly, b],
    });
    await flush();

    const ids = Array.from(container.querySelectorAll('.compare-pick')).map((el) => el.getAttribute('data-comp-id'));
    expect(ids).toEqual(['a', 'b', 'c', 'd', 'x']);
    // 对比篮顺序 [x, b] 优先作为默认选择
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 2 / 3');
    expect(pickButton(container, 'x').querySelector('.pick-order')).toHaveTextContent('1');
    expect(pickButton(container, 'x').querySelector('.pick-src')).toHaveTextContent('对比篮');
    expect(pickButton(container, 'b').querySelector('.pick-order')).toHaveTextContent('2');
    expect(pickButton(container, 'b').querySelector('.pick-src')).toBeNull();
    expect(pickButton(container, 'a').querySelector('.pick-order')).toHaveTextContent('+');
    expect(Array.from(container.querySelectorAll('.compare-table thead .cmp-col-name')).map((el) => el.textContent)).toEqual([
      '对比篮阵容',
      '阵容B',
    ]);
    expect(probes.compare?.ids).toEqual(['x', 'b']);
  });

  it('对比篮已有 3 个有效项时按对比篮顺序全选', async () => {
    const [a, b, c, d] = threeWayComps();
    const x = compareComp('x', '篮X');
    const y = compareComp('y', '篮Y');
    favoritesListMock.mockResolvedValueOnce({ favorites: [makeEntry(a), makeEntry(b), makeEntry(c), makeEntry(d)] });

    const { container } = renderFavoritesPage({ params: { view: 'compare' }, seedBasket: [x, y, b] });
    await flush();
    expect(pickButton(container, 'x').querySelector('.pick-order')).toHaveTextContent('1');
    expect(pickButton(container, 'y').querySelector('.pick-order')).toHaveTextContent('2');
    expect(pickButton(container, 'b').querySelector('.pick-order')).toHaveTextContent('3');
  });
});

describe('对比视图：点选 / 超限 / 不足 2 个 / 空候选', () => {
  it('点选上限 3：超限 toast 且不改写对比篮；移出/追加/表头 × 与少于 2 个提示', async () => {
    const [a, b, c, d] = threeWayComps();
    favoritesListMock.mockResolvedValueOnce({
      favorites: [makeEntry(a), makeEntry(b), makeEntry(c), makeEntry(d)],
    });
    const { container, probes } = renderFavoritesPage();
    await flush();

    // 从列表切到对比（默认前 3 个：a,b,c）
    fireEvent.click(screen.getByRole('button', { name: '阵容对比' }));
    await flush();
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 3 / 3');

    // 超限：点击 d → toast，选择不变
    fireEvent.click(pickButton(container, 'd'));
    expect(toastTexts()).toContain('最多选择 3 个阵容进行对比');
    expect(pickButton(container, 'd').querySelector('.pick-order')).toHaveTextContent('+');
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 3 / 3');
    expect(probes.compare?.list).toEqual([]);

    // 移除已选 b → [a,c]（2 个仍显示对比表）
    fireEvent.click(pickButton(container, 'b'));
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 2 / 3');
    expect(Array.from(container.querySelectorAll('.compare-table thead .cmp-col-name')).map((el) => el.textContent)).toEqual([
      '阵容A',
      '阵容C',
    ]);
    expect(pickButton(container, 'c').querySelector('.pick-order')).toHaveTextContent('2');

    // 追加 d → [a,c,d]
    fireEvent.click(pickButton(container, 'd'));
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 3 / 3');
    expect(Array.from(container.querySelectorAll('.compare-table thead .cmp-col-name')).map((el) => el.textContent)).toEqual([
      '阵容A',
      '阵容C',
      '阵容D',
    ]);
    expect(pickButton(container, 'd').querySelector('.pick-order')).toHaveTextContent('3');

    // 表头 × 移出第一列 a → [c,d]
    fireEvent.click(screen.getAllByRole('button', { name: '移出对比' })[0]);
    expect(Array.from(container.querySelectorAll('.compare-table thead .cmp-col-name')).map((el) => el.textContent)).toEqual([
      '阵容C',
      '阵容D',
    ]);

    // 再移出 c（第一列）→ 仅剩 1 个：显示少于 2 个提示
    fireEvent.click(screen.getAllByRole('button', { name: '移出对比' })[0]);
    expect(container.querySelector('.compare-table')).toBeNull();
    expect(screen.getByText('已选 1 个，再选 1–2 个阵容即可对比')).toBeInTheDocument();
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 1 / 3');
    // 全程未写回对比篮
    expect(probes.compare?.list).toEqual([]);
  });

  it('1 个候选时默认选 1 个并提示继续选择', async () => {
    favoritesListMock.mockResolvedValueOnce({
      favorites: [makeEntry(makeComp({ id: 'solo', name: '独苗阵容' }))],
    });
    const { container } = renderFavoritesPage({ params: { view: 'compare' } });
    await flush();
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 1 / 3');
    expect(container.querySelector('.compare-table')).toBeNull();
    expect(screen.getByText('已选 1 个，再选 1–2 个阵容即可对比')).toBeInTheDocument();
    expect(pickButton(container, 'solo').querySelector('.pick-order')).toHaveTextContent('1');
  });

  it('空候选：显示空态卡片与「去阵容页」按钮，点击跳转 comps', async () => {
    favoritesListMock.mockResolvedValueOnce({ favorites: [] });
    const { container, probes } = renderFavoritesPage({ params: { view: 'compare' } });
    await flush();

    expect(screen.getByText('还没有可对比的阵容')).toBeInTheDocument();
    expect(screen.getByText('从收藏中选择，或在阵容页把喜欢的阵容加入对比篮。')).toBeInTheDocument();
    expect(screen.getByText('请选择 2–3 个阵容进行对比')).toBeInTheDocument();
    expect(container.querySelector('.compare-candidates')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '去阵容页' }));
    expect(probes.shell?.activePage).toBe('comps');
  });
});

describe('对比视图：加载失败与刷新', () => {
  it('读取失败显示错误态与重试；重试成功后进入对比', async () => {
    const [a, b] = threeWayComps();
    favoritesListMock
      .mockRejectedValueOnce(new Error('后端异常'))
      .mockResolvedValueOnce({ favorites: [makeEntry(a), makeEntry(b)] });
    const { container } = renderFavoritesPage({ params: { view: 'compare' } });
    await flush();

    expect(screen.getByText('读取收藏失败')).toBeInTheDocument();
    expect(screen.getByText('后端异常')).toBeInTheDocument();
    expect(toastTexts()).toContain('读取收藏失败：后端异常');
    expect(container.querySelector('.compare-view')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 2 / 3');
    expect(container.querySelector('.compare-table')).not.toBeNull();
  });

  it('全局刷新在对比视图强制重拉收藏，新候选追加但已有选择保持不变', async () => {
    const [a, b, c, d] = threeWayComps();
    favoritesListMock
      .mockResolvedValueOnce({ favorites: [makeEntry(a), makeEntry(b)] })
      .mockResolvedValueOnce({ favorites: [makeEntry(a), makeEntry(b), makeEntry(c), makeEntry(d)] });
    const { container, probes } = renderFavoritesPage({ params: { view: 'compare' } });
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 2 / 3');

    await act(async () => {
      await probes.shell?.refreshCurrent();
    });
    await flush();
    expect(favoritesListMock).toHaveBeenCalledTimes(2);
    expect(container.querySelectorAll('.compare-pick')).toHaveLength(4);
    // 已初始化的选择保留 [a,b]，不自动补选新候选
    expect(container.querySelector('.compare-picker-head')).toHaveTextContent('已选 2 / 3');
    expect(Array.from(container.querySelectorAll('.compare-table thead .cmp-col-name')).map((el) => el.textContent)).toEqual([
      '阵容A',
      '阵容B',
    ]);
    expect(screen.getAllByRole('tab')[0].querySelector('.segment-count')).toHaveTextContent('4');
  });

  it('对比视图中刷新失败：错误态 + toast，重试可恢复', async () => {
    const [a, b] = threeWayComps();
    favoritesListMock
      .mockResolvedValueOnce({ favorites: [makeEntry(a), makeEntry(b)] })
      .mockRejectedValueOnce(new Error('刷新炸了'))
      .mockResolvedValueOnce({ favorites: [makeEntry(a), makeEntry(b)] });
    const { probes } = renderFavoritesPage({ params: { view: 'compare' } });
    await flush();

    await act(async () => {
      await probes.shell?.refreshCurrent();
    });
    await flush();
    expect(screen.getByText('读取收藏失败')).toBeInTheDocument();
    expect(screen.getByText('刷新炸了')).toBeInTheDocument();
    expect(toastTexts()).toContain('读取收藏失败：刷新炸了');
    expect(within(document.body).queryByText('刷新失败：刷新炸了')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await flush();
    expect(screen.queryByText('读取收藏失败')).toBeNull();
    expect(screen.getByText('选择要对比的阵容')).toBeInTheDocument();
  });
});
