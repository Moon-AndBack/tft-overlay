import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import type {
  CacheInfo,
  Comp,
  CompDetailResponse,
  CompsMeta,
  CompsResponse,
  Positioning,
  Trait,
  Unit,
} from '../../../types';
import { ToastProvider } from '../../../state/toast/ToastProvider';
import { FiltersProvider, useFilters } from '../../../state/filters/FiltersProvider';
import { FavoritesProvider } from '../../../state/favorites/FavoritesProvider';
import { CompareProvider } from '../../../state/compare/CompareProvider';
import { ShellProvider, useShell } from '../../../state/shell/ShellProvider';
import { CompsPage } from '../index';

export const CACHE_LIVE: CacheInfo = { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' };
export const CACHE_FALLBACK: CacheInfo = { fromCache: true, cachedAt: '2026-12-17T07:00:00.000Z' };

export const META: CompsMeta = {
  patch: '19.2',
  artifactVersion: 'set19-v48',
  runId: 'run-20261217',
  updatedAt: '2026-12-17T00:00:00.000Z',
  region: 'global',
  tier: 'PLATINUM+',
  window: '72',
  gameCount: 12345,
  newPatchAnalyzing: false,
};

export function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    key: 'U1',
    name: '测试英雄',
    imageUrl: 'https://img.test/u1.png',
    cost: 3,
    items: [],
    star: 2,
    role: 'carry',
    isCore: false,
    priority: null,
    unlock: [],
    ...overrides,
  };
}

export function makeTrait(overrides: Partial<Trait> = {}): Trait {
  return {
    key: 'T1',
    name: '测试羁绊',
    imageUrl: 'https://img.test/t1.png',
    count: 2,
    style: 'bronze',
    description: '',
    levels: [],
    ...overrides,
  };
}

export function makeComp(overrides: Partial<Comp> = {}): Comp {
  return {
    id: 'comp-1',
    name: '测试阵容',
    tier: 'S',
    rank: 3,
    stats: {
      avgPlacement: 4.12,
      winRate: 0.15,
      top2Rate: 0.3,
      top4Rate: 0.52,
      pickRate: 0.08,
      count: 1234,
      score: 9.5,
    },
    cost: 24,
    level: 9,
    isReroll: false,
    difficulty: 2,
    teamCode: '',
    units: [makeUnit()],
    flexUnits: [],
    traits: [makeTrait()],
    requirementBadges: [],
    ...overrides,
  };
}

export const POSITIONING: Positioning = {
  available: true,
  columns: 7,
  rows: 4,
  units: [
    {
      championKey: 'U_AHRI',
      name: '阿狸',
      cell: 0,
      concentration: 0.5,
      sampleN: 12,
      cost: 4,
      unlock: [],
    },
  ],
};

export function makeCompsResponse(
  comps: Comp[],
  meta: CompsMeta = META,
  cache: CacheInfo = CACHE_LIVE,
): CompsResponse {
  return { comps, meta, cache };
}

export function makeDetailResponse(
  comp: Comp,
  overrides: Partial<CompDetailResponse> = {},
): CompDetailResponse {
  return { comp, positioning: POSITIONING, meta: META, cache: CACHE_LIVE, ...overrides };
}

export function makeSampleComps(): Comp[] {
  return [
    makeComp({
      id: 'comp-s',
      name: '法师阿狸阵',
      tier: 'S',
      rank: 3,
      units: [makeUnit({ key: 'U_AHRI', name: '阿狸', cost: 4, isCore: true })],
      flexUnits: [makeUnit({ key: 'U_LULU', name: '璐璐', cost: 2 })],
      traits: [makeTrait({ key: 'T_MAGE', name: '法师' })],
    }),
    makeComp({
      id: 'comp-a',
      name: '战士盖伦阵',
      tier: 'A',
      rank: 8,
      units: [makeUnit({ key: 'U_GAREN', name: '盖伦', cost: 1, role: 'tank' })],
      traits: [makeTrait({ key: 'T_WAR', name: '战士' })],
    }),
    makeComp({
      id: 'comp-none',
      name: '未分级测试阵',
      tier: '未知',
      rank: 0,
      units: [],
      traits: [],
    }),
  ];
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <FiltersProvider>
        <FavoritesProvider>
          <CompareProvider>
            <ShellProvider>{children}</ShellProvider>
          </CompareProvider>
        </FavoritesProvider>
      </FiltersProvider>
    </ToastProvider>
  );
}

function ShellProbe() {
  const { activePage, params, status, refreshCurrent } = useShell();
  return (
    <div
      data-testid="shell-probe"
      data-page={activePage}
      data-params={JSON.stringify(params)}
      data-status={JSON.stringify(status)}
    >
      <button
        type="button"
        onClick={() => {
          void refreshCurrent();
        }}
      >
        全局刷新探测
      </button>
    </div>
  );
}

function FiltersProbe() {
  const { filters } = useFilters();
  return <div data-testid="filters-probe" data-filters={JSON.stringify(filters)} />;
}

export function renderComps() {
  return render(
    <Providers>
      <CompsPage params={{}} />
      <ShellProbe />
      <FiltersProbe />
    </Providers>,
  );
}

export function parseAttr(el: HTMLElement, attr: string): unknown {
  const raw = el.getAttribute(attr);
  return raw ? (JSON.parse(raw) as unknown) : null;
}

export interface ProbeStatus {
  loading: boolean;
  error: string | null;
  cache: CacheInfo | null;
  meta: CompsMeta | null;
  local: boolean;
  label: string;
}

export function readStatus(probe: HTMLElement): ProbeStatus {
  return parseAttr(probe, 'data-status') as ProbeStatus;
}

export async function flush(times = 6): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
