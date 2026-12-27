import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS } from '../../lib/filters';
import { FiltersProvider, useFilters, useFiltersSnapshot } from './FiltersProvider';

function wrapper({ children }: { children: ReactNode }) {
  return <FiltersProvider>{children}</FiltersProvider>;
}

describe('FiltersProvider', () => {
  it('初始为默认筛选条件', () => {
    const { result } = renderHook(() => useFilters(), { wrapper });
    expect(result.current.filters).toEqual({ ...DEFAULT_FILTERS });
  });

  it('setFilters 合并 patch 并规范化（空值回退默认）', () => {
    const { result } = renderHook(() => useFilters(), { wrapper });
    let next = result.current.filters;
    act(() => {
      next = result.current.setFilters({ region: ' kr ' });
    });
    expect(next).toEqual({ region: 'kr', tier: 'EMERALD+', window: '72' });
    expect(result.current.filters).toEqual(next);

    act(() => {
      next = result.current.setFilters({ tier: 'MASTER', window: '' });
    });
    expect(next).toEqual({ region: 'kr', tier: 'MASTER', window: '72' });
    expect(result.current.filters).toEqual(next);

    act(() => {
      next = result.current.setFilters({});
    });
    expect(next).toEqual({ region: 'kr', tier: 'MASTER', window: '72' });

    act(() => {
      next = result.current.setFilters(null);
    });
    expect(next).toEqual({ region: 'kr', tier: 'MASTER', window: '72' });
  });

  it('连续调用 setFilters 基于最新值合并', () => {
    const { result } = renderHook(() => useFilters(), { wrapper });
    act(() => {
      result.current.setFilters({ region: 'na' });
      result.current.setFilters({ tier: 'CHALLENGER' });
    });
    expect(result.current.filters).toEqual({ region: 'na', tier: 'CHALLENGER', window: '72' });
  });

  it('setFilters 合并历史补丁 version / runId，空值回退最新补丁', () => {
    const { result } = renderHook(() => useFilters(), { wrapper });
    act(() => {
      result.current.setFilters({ version: '19.2', runId: 'run-1' });
    });
    expect(result.current.filters).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
      version: '19.2',
      runId: 'run-1',
    });

    act(() => {
      result.current.setFilters({ region: 'kr' });
    });
    expect(result.current.filters).toEqual({
      region: 'kr',
      tier: 'EMERALD+',
      window: '72',
      version: '19.2',
      runId: 'run-1',
    });

    act(() => {
      result.current.setFilters({ version: '', runId: '' });
    });
    expect(result.current.filters).toEqual({ region: 'kr', tier: 'EMERALD+', window: '72' });
  });

  it('useFiltersSnapshot 仅在挂载时取一次快照', () => {
    const { result } = renderHook(
      () => ({ filters: useFilters(), snapshot: useFiltersSnapshot() }),
      { wrapper },
    );
    expect(result.current.snapshot).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    act(() => {
      result.current.filters.setFilters({ region: 'euw', tier: 'DIAMOND' });
    });
    expect(result.current.filters.filters).toEqual({
      region: 'euw',
      tier: 'DIAMOND',
      window: '72',
    });
    expect(result.current.snapshot).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
  });
});
