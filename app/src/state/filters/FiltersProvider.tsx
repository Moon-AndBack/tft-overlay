/**
 * 全局筛选条件（region / tier / window + 可选历史补丁 version / runId），
 * 合并与规范化对齐旧 store.setFilters。
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CompFilters } from '../../types';
import { DEFAULT_FILTERS, resolveFilters } from '../../lib/filters';

export interface FiltersContextValue {
  filters: CompFilters;
  setFilters: (patch?: Partial<CompFilters> | null) => CompFilters;
}

const FiltersContext = createContext<FiltersContextValue | null>(null);

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [filters, setFiltersState] = useState<CompFilters>(() => resolveFilters(DEFAULT_FILTERS));
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const setFilters = useCallback((patch?: Partial<CompFilters> | null): CompFilters => {
    const prev = filtersRef.current;
    const p = patch && typeof patch === 'object' ? patch : {};
    const merged: Record<string, unknown> = {
      region: p.region !== undefined ? p.region : prev.region,
      tier: p.tier !== undefined ? p.tier : prev.tier,
      window: p.window !== undefined ? p.window : prev.window,
      version: p.version !== undefined ? p.version : prev.version,
      runId: p.runId !== undefined ? p.runId : prev.runId,
    };
    const next = resolveFilters(merged);
    filtersRef.current = next;
    setFiltersState(next);
    return next;
  }, []);

  const value = useMemo<FiltersContextValue>(
    () => ({ filters, setFilters }),
    [filters, setFilters],
  );

  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

export function useFilters(): FiltersContextValue {
  const ctx = useContext(FiltersContext);
  if (!ctx) throw new Error('useFilters 必须在 FiltersProvider 内使用');
  return ctx;
}

/** 挂载时取一次筛选快照（后续筛选变化不更新该快照）。 */
export function useFiltersSnapshot(): CompFilters {
  const { filters } = useFilters();
  const [snapshot] = useState<CompFilters>(() => ({ ...filters }));
  return snapshot;
}
