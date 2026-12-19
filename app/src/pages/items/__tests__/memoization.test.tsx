import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '../../../types';
import { ItemsGuideList } from '../ItemsGuideList';
import { ItemsRankView } from '../ItemsRankView';
import type { RankSortDir } from '../itemRankLogic';
import { DEFAULT_RANK_CATEGORY, DEFAULT_RANK_SORT_KEY } from '../itemRankLogic';
import { makeItem, makeStat, makeStatsResponse } from './fixtures';

// SafeImg 在每行中固定渲染一次：计数即可判断行组件是否真正重渲染。
const probe = vi.hoisted(() => ({ renders: 0 }));

vi.mock('../../../components/ui/SafeImg', () => ({
  SafeImg: () => {
    probe.renders += 1;
    return null;
  },
}));

const noop = (): void => undefined;
const noopSort = (): void => undefined;

function GuideHarness({ items }: { items: readonly Item[] }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        无关更新 {tick}
      </button>
      <ItemsGuideList items={items} search="" onClearSearch={noop} onOpen={noop} />
    </div>
  );
}

describe('GuideItemRow memo', () => {
  beforeEach(() => {
    probe.renders = 0;
  });

  it('父级无关状态更新时不重渲染，单条装备变化时仅该行重渲染', () => {
    const itemA = makeItem({ key: 'A', name: '装备甲' });
    const itemB = makeItem({ key: 'B', name: '装备乙' });
    const { rerender } = render(<GuideHarness items={[itemA, itemB]} />);
    expect(probe.renders).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: /无关更新/ }));
    expect(probe.renders).toBe(2);

    rerender(<GuideHarness items={[makeItem({ key: 'A', name: '装备甲（新）' }), itemB]} />);
    expect(probe.renders).toBe(3);
  });
});

const STATS = makeStatsResponse([
  makeStat({ key: 'S1', name: '成装一', category: 'core', avgPlacement: 3.5, totalCount: 2000 }),
  makeStat({ key: 'S2', name: '成装二', category: 'core', avgPlacement: 4.5, totalCount: 1500 }),
]);

function RankHarness({ dir }: { dir: RankSortDir }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        无关更新 {tick}
      </button>
      <ItemsRankView
        loading={false}
        error={null}
        data={STATS}
        rankCategory={DEFAULT_RANK_CATEGORY}
        sortKey={DEFAULT_RANK_SORT_KEY}
        sortDir={dir}
        search=""
        onSwitchCategory={noop}
        onChangeSort={noopSort}
        onOpenItem={noop}
        onRetry={noop}
        onClearSearch={noop}
      />
    </div>
  );
}

describe('ItemRankRow memo', () => {
  beforeEach(() => {
    probe.renders = 0;
  });

  it('父级无关状态更新时不重渲染，排序变化时名次受影响的行正常重渲染', () => {
    const { rerender } = render(<RankHarness dir="asc" />);
    expect(probe.renders).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: /无关更新/ }));
    expect(probe.renders).toBe(2);

    rerender(<RankHarness dir="desc" />);
    expect(probe.renders).toBeGreaterThan(2);
  });
});
