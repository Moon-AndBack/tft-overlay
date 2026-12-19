import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  champions as apiChampions,
  comps as apiComps,
  itemDetail as apiItemDetail,
  itemsGuide as apiItemsGuide,
} from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import {
  flush,
  makeChampion,
  makeChampionsResponse,
  makeComp,
  makeCompsResponse,
  makeItem,
  makeItemDetailResponse,
  makeItemsResponse,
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

const CHAMPS = [
  makeChampion({ key: 'C1', name: '一费甲', cost: 1 }),
  makeChampion({ key: 'C2', name: '二费乙', cost: 2 }),
  makeChampion({ key: 'C3', name: '三费丙', cost: 3 }),
  makeChampion({ key: 'C7', name: '七费棱彩', cost: 7 }),
];
const MATCH_COMPS = [
  makeComp({ id: 'one', name: '一费阵容', units: [makeUnit({ key: 'C1', name: '一费甲' })] }),
];

function setupDefaults(): void {
  itemsGuideMock.mockResolvedValue(makeItemsResponse([makeItem()]));
  compsMock.mockResolvedValue(makeCompsResponse(MATCH_COMPS));
  championsMock.mockResolvedValue(makeChampionsResponse(CHAMPS));
  itemDetailMock.mockResolvedValue(makeItemDetailResponse('IE', []));
}

function heroNames(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.rec-hero-pick .rec-hero-pick-name')).map(
    (el) => el.textContent ?? '',
  );
}

function heroButton(container: HTMLElement, name: string): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll<HTMLButtonElement>('.rec-hero-pick')).find(
    (el) => el.querySelector('.rec-hero-pick-name')?.textContent === name,
  );
  if (!btn) throw new Error(`未找到英雄按钮：${name}`);
  return btn;
}

function costButton(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

beforeEach(() => {
  dataCache.clearCache();
  vi.resetAllMocks();
  setupDefaults();
});

describe('阵容匹配 · 费用筛选', () => {
  it('费用 chips 多选过滤可选英雄（全部 / 单选 / 多选 / 取消），未知费用在「全部」下可见', async () => {
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();

    expect(heroNames(container)).toEqual(['一费甲', '二费乙', '三费丙', '七费棱彩']);
    expect(costButton('全部')).toHaveClass('cost-chip', 'is-active');
    expect(costButton('全部')).toHaveAttribute('aria-pressed', 'true');
    expect(costButton('1 费')).toHaveClass('cost-chip', 'cost-1');
    expect(costButton('1 费')).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('.rec-cost-count')).toHaveTextContent('4 / 4 个英雄');

    // 单选 2 费
    fireEvent.click(costButton('2 费'));
    expect(heroNames(container)).toEqual(['二费乙']);
    expect(costButton('2 费')).toHaveClass('is-active');
    expect(costButton('2 费')).toHaveAttribute('aria-pressed', 'true');
    expect(costButton('全部')).not.toHaveClass('is-active');
    expect(container.querySelector('.rec-cost-count')).toHaveTextContent('1 / 4 个英雄');

    // 多选 2 + 3 费（并集）
    fireEvent.click(costButton('3 费'));
    expect(heroNames(container)).toEqual(['二费乙', '三费丙']);

    // 取消 2 费只剩 3 费
    fireEvent.click(costButton('2 费'));
    expect(heroNames(container)).toEqual(['三费丙']);

    // 5 费筛选不包含 7 费棱彩：空结果提示
    fireEvent.click(costButton('3 费'));
    fireEvent.click(costButton('5 费'));
    expect(heroNames(container)).toEqual([]);
    expect(container.querySelector('.rec-picker-empty')).toBeInTheDocument();
    expect(container.querySelector('.rec-cost-note')).toHaveTextContent(
      '当前费用筛选下没有可选英雄，试试其他费用。',
    );

    // 全部重置
    fireEvent.click(costButton('全部'));
    expect(heroNames(container)).toEqual(['一费甲', '二费乙', '三费丙', '七费棱彩']);
    expect(container.querySelector('.rec-cost-note')).toBeNull();
  });

  it('已选英雄与匹配结果不受筛选影响：保留已选 chip、匹配卡照常，并提示不在筛选内', async () => {
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();

    fireEvent.click(heroButton(container, '一费甲'));
    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(1);
    expect(container.querySelector('.rec-match-card .rec-match-name')).toHaveTextContent('一费阵容');

    // 筛选 3 费：一费甲不在可选列表，但已选与匹配结果保留
    fireEvent.click(costButton('3 费'));
    expect(heroNames(container)).toEqual(['三费丙']);
    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(1);
    expect(container.querySelector('.rec-chosen-name')).toHaveTextContent('一费甲');
    expect(container.querySelectorAll('.rec-match-card')).toHaveLength(1);
    expect(container.querySelector('.rec-match-card .rec-match-name')).toHaveTextContent('一费阵容');
    expect(container.querySelector('.rec-cost-note')).toHaveTextContent(
      '已选中有 1 个英雄不在当前费用筛选内，仍会参与匹配',
    );

    // 再选 3 费丙（可选列表内），筛选变化不改变已选
    fireEvent.click(heroButton(container, '三费丙'));
    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(2);
    expect(container.querySelector('.rec-cost-note')).toHaveTextContent(
      '已选中有 1 个英雄不在当前费用筛选内，仍会参与匹配',
    );

    // 回到全部：提示消失，已选不变
    fireEvent.click(costButton('全部'));
    expect(container.querySelector('.rec-cost-note')).toBeNull();
    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(2);
  });

  it('「5费+」匹配 6 费及以上（不含 5 费），与 5 费多选叠加、再点取消', async () => {
    championsMock.mockResolvedValue(
      makeChampionsResponse([
        makeChampion({ key: 'C1', name: '一费甲', cost: 1 }),
        makeChampion({ key: 'C5', name: '五费戊', cost: 5 }),
        makeChampion({ key: 'C6', name: '六费己', cost: 6 }),
        makeChampion({ key: 'C7', name: '七费棱彩', cost: 7 }),
      ]),
    );
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();

    const plus = costButton('5费+');
    expect(plus).toHaveClass('cost-chip', 'cost-plus');
    expect(plus).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('.rec-cost-count')).toHaveTextContent('4 / 4 个英雄');

    // 5费+：6/7 费命中，5 费与 1 费不命中
    fireEvent.click(plus);
    expect(heroNames(container)).toEqual(['六费己', '七费棱彩']);
    expect(plus).toHaveAttribute('aria-pressed', 'true');
    expect(costButton('全部')).not.toHaveClass('is-active');
    expect(container.querySelector('.rec-cost-count')).toHaveTextContent('2 / 4 个英雄');

    // 与 5 费叠加：并集（5 费精确 + 5费+）
    fireEvent.click(costButton('5 费'));
    expect(heroNames(container)).toEqual(['五费戊', '六费己', '七费棱彩']);
    expect(container.querySelector('.rec-cost-count')).toHaveTextContent('3 / 4 个英雄');

    // 再次点击 5费+：取消，只剩 5 费
    fireEvent.click(plus);
    expect(heroNames(container)).toEqual(['五费戊']);
    expect(plus).toHaveAttribute('aria-pressed', 'false');

    // 全部重置
    fireEvent.click(costButton('全部'));
    expect(heroNames(container)).toEqual(['一费甲', '五费戊', '六费己', '七费棱彩']);
  });

  it('「5费+」下已选 6/7 费不算隐藏，已选 5 费仍提示隐藏', async () => {
    championsMock.mockResolvedValue(
      makeChampionsResponse([
        makeChampion({ key: 'C5', name: '五费戊', cost: 5 }),
        makeChampion({ key: 'C6', name: '六费己', cost: 6 }),
        makeChampion({ key: 'C7', name: '七费棱彩', cost: 7 }),
      ]),
    );
    const { container } = renderRecommendPage({ recommend: { tab: 'match' } });
    await flush();

    fireEvent.click(heroButton(container, '五费戊'));
    fireEvent.click(heroButton(container, '六费己'));
    fireEvent.click(heroButton(container, '七费棱彩'));
    fireEvent.click(costButton('5费+'));

    expect(container.querySelectorAll('.rec-chosen-chip')).toHaveLength(3);
    expect(container.querySelector('.rec-cost-note')).toHaveTextContent(
      '已选中有 1 个英雄不在当前费用筛选内，仍会参与匹配',
    );
  });
});
