/**
 * 散件合成计数 hook：跨 tab 持有 craftCounts，上限 9 时 toast 警告。
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { useToast } from '../../state/toast/ToastProvider';
import {
  decrementCraftCount,
  incrementCraftCount,
  pruneCraftCounts,
  removeCraftCount,
  totalCraftCount,
} from './craftLogic';
import type { CraftCounts } from './craftLogic';

export interface CraftCountsController {
  counts: CraftCounts;
  total: number;
  increment: (key: string) => boolean;
  decrement: (key: string) => void;
  remove: (key: string) => void;
  clear: () => void;
  prune: (validKeys: ReadonlySet<string>) => void;
}

export function useCraftCounts(): CraftCountsController {
  const toast = useToast();
  const [counts, setCounts] = useState<CraftCounts>(() => ({}));
  const countsRef = useRef<CraftCounts>(counts);
  countsRef.current = counts;

  const commit = useCallback((next: CraftCounts): void => {
    countsRef.current = next;
    setCounts(next);
  }, []);

  const increment = useCallback(
    (key: string): boolean => {
      const res = incrementCraftCount(countsRef.current, key);
      if (res.hitLimit) {
        toast('单个散件最多计数 9 件', 'warn', 2200);
        return false;
      }
      if (!res.changed) return false;
      commit(res.counts);
      return true;
    },
    [commit, toast],
  );

  const decrement = useCallback(
    (key: string): void => {
      const next = decrementCraftCount(countsRef.current, key);
      if (next !== countsRef.current) commit(next);
    },
    [commit],
  );

  const remove = useCallback(
    (key: string): void => {
      const next = removeCraftCount(countsRef.current, key);
      if (next !== countsRef.current) commit(next);
    },
    [commit],
  );

  const clear = useCallback((): void => {
    if (Object.keys(countsRef.current).length === 0) return;
    commit({});
  }, [commit]);

  const prune = useCallback(
    (validKeys: ReadonlySet<string>): void => {
      const next = pruneCraftCounts(countsRef.current, validKeys);
      if (next !== countsRef.current) commit(next);
    },
    [commit],
  );

  const total = useMemo(() => totalCraftCount(counts), [counts]);

  return { counts, total, increment, decrement, remove, clear, prune };
}
