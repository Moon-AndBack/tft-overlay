import { useCallback, useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Champion, Comp } from '../../../types';
import type { ItemDetailEntry } from '../../../state/hooks/useItemDetail';
import type { ItemUsage } from '../craftLogic';
import { MatchTab } from '../MatchTab';
import { CraftResultCard } from '../CraftResultCard';
import { makeChampion, makeComp, makeItem, makeUnit } from './fixtures';

// 子组件渲染计数作为卡片是否重渲染的探针。
const tierProbe = vi.hoisted(() => ({ renders: 0 }));
const panelProbe = vi.hoisted(() => ({ renders: 0 }));

vi.mock('../../../components/data/TierBadge', () => ({
  TierBadge: () => {
    tierProbe.renders += 1;
    return null;
  },
}));

vi.mock('../CraftChampionsPanel', () => ({
  CraftChampionsPanel: () => {
    panelProbe.renders += 1;
    return null;
  },
}));

const AHRI = makeChampion({ key: 'CH1', name: '阿狸', cost: 3 });
const GAREN = makeChampion({ key: 'CH2', name: '盖伦', cost: 1 });
const CHAMPS: Champion[] = [AHRI, GAREN];

const MATCH_COMP = makeComp({
  id: 'match-1',
  name: '阿狸主C阵',
  tier: 'S',
  rank: 1,
  units: [makeUnit({ key: 'CH1', name: '阿狸', isCore: true })],
  traits: [],
});
const COMPS: Comp[] = [MATCH_COMP];

function MatchHarness({ champs, comps }: { champs: Champion[]; comps: Comp[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [costs, setCosts] = useState<number[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const toggleHero = useCallback((key: string) => {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }, []);
  const clearHeroes = useCallback(() => setSelected([]), []);
  const toggleComp = useCallback((compId: string) => {
    setExpandedId((prev) => (prev === compId ? null : compId));
  }, []);
  const goComps = useCallback(() => undefined, []);
  const retry = useCallback(() => undefined, []);
  const toggleCost = useCallback((raw: string) => {
    setCosts((prev) => {
      if (raw === 'all') return [];
      const cost = Number(raw);
      return prev.includes(cost) ? prev.filter((c) => c !== cost) : [...prev, cost];
    });
  }, []);

  return (
    <MatchTab
      champs={champs}
      champsLoading={false}
      champsError={null}
      comps={comps}
      compsLoading={false}
      compsError={null}
      selectedKeys={selected}
      expandedId={expandedId}
      query={query}
      onQueryChange={setQuery}
      onToggleHero={toggleHero}
      onClearHeroes={clearHeroes}
      onToggleComp={toggleComp}
      onGoComps={goComps}
      onRetry={retry}
      costs={costs}
      onToggleCost={toggleCost}
    />
  );
}

describe('MatchCard memo', () => {
  beforeEach(() => {
    tierProbe.renders = 0;
  });

  it('费用筛选等无关状态更新不重渲染匹配卡片，展开仅重渲染对应卡片', () => {
    const { container } = render(<MatchHarness champs={CHAMPS} comps={COMPS} />);
    const picker = container.querySelector('.rec-picker-list');
    expect(picker).not.toBeNull();
    fireEvent.click(within(picker as HTMLElement).getByRole('button', { name: /阿狸/ }));

    const afterSelect = tierProbe.renders;
    expect(afterSelect).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: '1 费' }));
    expect(tierProbe.renders).toBe(afterSelect);

    fireEvent.click(screen.getByRole('button', { name: /阿狸主C阵/ }));
    expect(tierProbe.renders).toBe(afterSelect + 1);
  });
});

const CRAFT_ITEM = makeItem({ key: 'IE', name: '无尽之刃', components: [] });
const USAGE_INDEX: ReadonlyMap<string, ItemUsage[]> = new Map();
const noopDetail = (): void => undefined;

function CraftHarness({ entry }: { entry: ItemDetailEntry | null }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        无关更新 {tick}
      </button>
      <CraftResultCard
        item={CRAFT_ITEM}
        itemUsageIndex={USAGE_INDEX}
        entry={entry}
        onToggleDetail={noopDetail}
        onToggleMoreDetail={noopDetail}
        onRetryDetail={noopDetail}
      />
    </div>
  );
}

describe('CraftResultCard memo', () => {
  beforeEach(() => {
    panelProbe.renders = 0;
  });

  it('父级无关状态更新时不重渲染，entry 变化时正常重渲染', () => {
    const entry: ItemDetailEntry = {
      open: false,
      showAll: false,
      loading: false,
      loaded: false,
      error: null,
      data: null,
    };
    const { rerender } = render(<CraftHarness entry={entry} />);
    expect(panelProbe.renders).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /无关更新/ }));
    expect(panelProbe.renders).toBe(1);

    rerender(<CraftHarness entry={{ ...entry, open: true }} />);
    expect(panelProbe.renders).toBe(2);
  });
});
