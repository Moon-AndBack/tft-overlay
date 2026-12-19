import { useCallback, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Champion, Comp } from '../../../types';
import { ChampionCard } from '../ChampionCard';
import { ChampionFitSection } from '../ChampionFitSection';

// 子组件渲染计数作为卡片是否重渲染的探针。
const safeImg = vi.hoisted(() => ({ renders: 0 }));
const tierBadge = vi.hoisted(() => ({ renders: 0 }));

vi.mock('../../../components/ui/SafeImg', () => ({
  SafeImg: () => {
    safeImg.renders += 1;
    return null;
  },
}));

vi.mock('../../../components/data/TierBadge', () => ({
  TierBadge: () => {
    tierBadge.renders += 1;
    return null;
  },
}));

const noop = (): void => undefined;

function makeChampion(key: string, name: string): Champion {
  return {
    key,
    name,
    cost: 3,
    imageUrl: `https://img.test/${key}.png`,
    traits: [],
    stats: { totalCount: 100, winCount: 10, top4Count: 50, avgPlacement: 4.2, winRate: 0.1, top4Rate: 0.5 },
    ability: { name: '', description: '', imageUrl: '' },
    role: '',
    unlock: [],
  };
}

function makeFitComp(id: string, name: string): Comp {
  return {
    id,
    name,
    tier: 'S',
    rank: 1,
    stats: {
      avgPlacement: 4.2,
      winRate: 0.1,
      top2Rate: 0.2,
      top4Rate: 0.5,
      pickRate: 0.05,
      count: 100,
      score: 9,
    },
    cost: 10,
    level: 8,
    isReroll: false,
    difficulty: 1,
    teamCode: '',
    units: [
      {
        key: 'CH1',
        name: '记忆化英雄',
        imageUrl: '',
        cost: 3,
        items: [],
        star: 2,
        role: 'carry',
        isCore: true,
        priority: null,
        unlock: [],
      },
    ],
    flexUnits: [],
    traits: [],
    requirementBadges: [],
  };
}

const CHAMPION_A = makeChampion('CH1', '记忆化英雄甲');

function ChampionHarness({ champion }: { champion: Champion }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        无关更新 {tick}
      </button>
      <ChampionCard champion={champion} onOpen={noop} />
    </div>
  );
}

describe('ChampionCard memo', () => {
  beforeEach(() => {
    safeImg.renders = 0;
  });

  it('父级无关状态更新时不重渲染，champion 变化时正常重渲染', () => {
    const { rerender } = render(<ChampionHarness champion={CHAMPION_A} />);
    expect(safeImg.renders).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /无关更新/ }));
    expect(safeImg.renders).toBe(1);

    rerender(<ChampionHarness champion={makeChampion('CH1', '记忆化英雄甲')} />);
    expect(safeImg.renders).toBe(2);
  });
});

const FIT_COMPS: Comp[] = [makeFitComp('fit-a', '适配阵容甲'), makeFitComp('fit-b', '适配阵容乙')];

function FitHarness({ comps }: { comps: readonly Comp[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const handleToggle = useCallback((id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  }, []);
  const handleGoComps = useCallback(() => undefined, []);
  return (
    <ChampionFitSection
      championKey="CH1"
      loading={false}
      error={null}
      comps={comps}
      expandedFitId={expandedId}
      onToggleFit={handleToggle}
      onRetryFit={noop}
      onGoComps={handleGoComps}
    />
  );
}

describe('FitCompCard memo', () => {
  beforeEach(() => {
    tierBadge.renders = 0;
  });

  it('展开一张卡片时仅该卡片重渲染，其余卡片保持记忆化', () => {
    render(<FitHarness comps={FIT_COMPS} />);
    expect(tierBadge.renders).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: /适配阵容甲/ }));
    expect(tierBadge.renders).toBe(3);

    fireEvent.click(screen.getByRole('button', { name: /适配阵容乙/ }));
    // 甲收起（重渲染）+ 乙展开（重渲染）：每次只有一张卡片变化。
    expect(tierBadge.renders).toBe(5);
  });
});
