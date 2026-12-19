/**
 * 对比篮：最多 3 个 Comp 的深拷贝快照，行为与返回形状对齐旧版 store：
 * - addCompare: 无效 → {ok:false, reason:'invalid'}；重复 → {ok:true, added:false, already:true, reason:'already'}；
 *   满 3 个 → {ok:false, reason:'full'}；成功 → {ok:true, added:true, list}
 * - removeCompare: {ok:true, removed, list}
 * - toggleCompare: 存在则移除，否则加入
 * - clearCompare: {ok:true, list:[]}
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Comp } from '../../types';

export const MAX_COMPARE = 3;

export type CompareReason = 'full' | 'invalid' | 'already';

export interface CompareAddResult {
  ok: boolean;
  added: boolean;
  already?: boolean;
  reason?: CompareReason;
  list: Comp[];
}

export interface CompareRemoveResult {
  ok: boolean;
  removed: boolean;
  list: Comp[];
}

export interface CompareToggleResult {
  ok: boolean;
  added: boolean;
  removed: boolean;
  reason?: CompareReason;
  list: Comp[];
}

export interface CompareClearResult {
  ok: boolean;
  list: Comp[];
}

export interface CompareContextValue {
  list: Comp[];
  ids: string[];
  count: number;
  inCompare: (id: string) => boolean;
  addCompare: (comp: Comp) => CompareAddResult;
  removeCompare: (id: string) => CompareRemoveResult;
  toggleCompare: (comp: Comp) => CompareToggleResult;
  clearCompare: () => CompareClearResult;
}

const CompareContext = createContext<CompareContextValue | null>(null);

function cloneSnapshot(comp: unknown): Comp | null {
  if (!comp || typeof comp !== 'object') return null;
  const id: unknown = Reflect.get(comp, 'id');
  if (typeof id !== 'string' || !id) return null;
  try {
    const parsed: unknown = JSON.parse(JSON.stringify(comp));
    return parsed && typeof parsed === 'object' ? (parsed as Comp) : null;
  } catch {
    return null;
  }
}

export function CompareProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Comp[]>([]);
  const listRef = useRef<Comp[]>([]);
  listRef.current = list;

  const commit = useCallback((next: Comp[]): void => {
    listRef.current = next;
    setList(next);
  }, []);

  const snapshotList = useCallback((): Comp[] => listRef.current.slice(), []);

  const inCompare = useCallback((id: string): boolean => {
    if (typeof id !== 'string' || !id) return false;
    return listRef.current.some((comp) => comp && comp.id === id);
  }, []);

  const addCompare = useCallback(
    (comp: Comp): CompareAddResult => {
      const snapshot = cloneSnapshot(comp);
      if (!snapshot) {
        return { ok: false, reason: 'invalid', added: false, list: snapshotList() };
      }
      if (inCompare(snapshot.id)) {
        return {
          ok: true,
          added: false,
          already: true,
          reason: 'already',
          list: snapshotList(),
        };
      }
      if (listRef.current.length >= MAX_COMPARE) {
        return { ok: false, reason: 'full', added: false, list: snapshotList() };
      }
      commit([...listRef.current, snapshot]);
      return { ok: true, added: true, list: snapshotList() };
    },
    [commit, inCompare, snapshotList],
  );

  const removeCompare = useCallback(
    (id: string): CompareRemoveResult => {
      const before = listRef.current;
      const next = before.filter((comp) => !(comp && comp.id === id));
      const removed = next.length !== before.length;
      if (removed) commit(next);
      return { ok: true, removed, list: snapshotList() };
    },
    [commit, snapshotList],
  );

  const toggleCompare = useCallback(
    (comp: Comp): CompareToggleResult => {
      if (!comp || typeof comp !== 'object' || typeof comp.id !== 'string' || !comp.id) {
        return {
          ok: false,
          reason: 'invalid',
          added: false,
          removed: false,
          list: snapshotList(),
        };
      }
      if (inCompare(comp.id)) {
        const res = removeCompare(comp.id);
        return { ok: res.ok, removed: true, added: false, list: res.list };
      }
      const res = addCompare(comp);
      return {
        ok: res.ok,
        removed: false,
        added: !!res.added,
        reason: res.reason,
        list: res.list,
      };
    },
    [addCompare, inCompare, removeCompare, snapshotList],
  );

  const clearCompare = useCallback((): CompareClearResult => {
    if (!listRef.current.length) return { ok: true, list: [] };
    commit([]);
    return { ok: true, list: [] };
  }, [commit]);

  const value = useMemo<CompareContextValue>(() => {
    const ids = list.map((comp) => comp.id);
    return {
      list,
      ids,
      count: list.length,
      inCompare,
      addCompare,
      removeCompare,
      toggleCompare,
      clearCompare,
    };
  }, [list, inCompare, addCompare, removeCompare, toggleCompare, clearCompare]);

  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error('useCompare 必须在 CompareProvider 内使用');
  return ctx;
}
