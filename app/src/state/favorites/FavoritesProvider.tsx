/**
 * 收藏状态（与后端 favorites_* 同步），行为照搬旧版 store 的收藏部分：
 * - loadFavorites({ force }): 并发去重、已加载直接返回；失败置 error/loaded=false 并 rethrow
 * - saveFavorite / removeFavorite / toggleFavorite：校验与错误文案一致
 * - sanitize：comp 为对象且 comp.id 非空字符串；savedAt 非字符串转 ''
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Comp, FavoriteEntry } from '../../types';
import { favoritesList, favoritesRemove, favoritesSave } from '../../api';
import { normalizeErrorMessage } from '../../api/errors';

export interface FavoritesState {
  entries: FavoriteEntry[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

export interface LoadFavoritesOptions {
  force?: boolean;
}

export interface ToggleFavoriteResult {
  favorited: boolean;
  favorites: FavoriteEntry[];
}

export interface FavoritesContextValue extends FavoritesState {
  loadFavorites: (options?: LoadFavoritesOptions) => Promise<FavoriteEntry[]>;
  saveFavorite: (comp: Comp) => Promise<FavoriteEntry[]>;
  removeFavorite: (id: string) => Promise<FavoriteEntry[]>;
  toggleFavorite: (comp: Comp) => Promise<ToggleFavoriteResult>;
  isFavorite: (id: string) => boolean;
  getFavoriteEntry: (id: string) => FavoriteEntry | null;
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

const INVALID_COMP_MESSAGE = '阵容缺少有效 id，无法收藏';

function isCompLike(value: unknown): value is Comp {
  if (!value || typeof value !== 'object') return false;
  const id: unknown = Reflect.get(value, 'id');
  return typeof id === 'string' && id.length > 0;
}

export function sanitizeFavorites(response: unknown): FavoriteEntry[] {
  if (!response || typeof response !== 'object') return [];
  const rawList: unknown = Reflect.get(response, 'favorites');
  const list: unknown[] = Array.isArray(rawList) ? rawList : [];
  const out: FavoriteEntry[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const comp: unknown = Reflect.get(raw, 'comp');
    if (!isCompLike(comp)) continue;
    const savedAt: unknown = Reflect.get(raw, 'savedAt');
    out.push({ comp, savedAt: typeof savedAt === 'string' ? savedAt : '' });
  }
  return out;
}

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<FavoritesState>({
    entries: [],
    loaded: false,
    loading: false,
    error: null,
  });
  const stateRef = useRef(state);
  const inFlightRef = useRef<Promise<FavoriteEntry[]> | null>(null);
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current++;
    };
  }, []);

  const commit = useCallback((next: FavoritesState): void => {
    stateRef.current = next;
    if (mountedRef.current) setState(next);
  }, []);

  const loadFavorites = useCallback(
    (options?: LoadFavoritesOptions): Promise<FavoriteEntry[]> => {
      const force = !!options?.force;
      const current = stateRef.current;
      if (current.loaded && !force) return Promise.resolve(current.entries.slice());
      if (inFlightRef.current && !force) return inFlightRef.current;

      const seq = ++loadSeqRef.current;
      commit({ ...current, loading: true, error: null });

      let promise: Promise<FavoriteEntry[]> | null = null;
      const run = (async (): Promise<FavoriteEntry[]> => {
        try {
          const res = await favoritesList();
          const list = sanitizeFavorites(res);
          if (seq === loadSeqRef.current) {
            commit({ entries: list, loaded: true, loading: false, error: null });
          }
          return list.slice();
        } catch (err) {
          const message = normalizeErrorMessage(err);
          if (seq === loadSeqRef.current) {
            commit({
              entries: stateRef.current.entries,
              loaded: false,
              loading: false,
              error: message,
            });
          }
          throw err;
        } finally {
          if (inFlightRef.current === promise) inFlightRef.current = null;
        }
      })();
      promise = run;
      inFlightRef.current = run;
      return run;
    },
    [commit],
  );

  const saveFavorite = useCallback(
    async (comp: Comp): Promise<FavoriteEntry[]> => {
      if (!isCompLike(comp)) throw new Error(INVALID_COMP_MESSAGE);
      const res = await favoritesSave(comp);
      const list = sanitizeFavorites(res);
      commit({ ...stateRef.current, entries: list, loaded: true, loading: false, error: null });
      return list.slice();
    },
    [commit],
  );

  const removeFavorite = useCallback(
    async (id: string): Promise<FavoriteEntry[]> => {
      if (typeof id !== 'string' || !id) return stateRef.current.entries.slice();
      const res = await favoritesRemove(id);
      const list = sanitizeFavorites(res);
      commit({ ...stateRef.current, entries: list, loaded: true, loading: false, error: null });
      return list.slice();
    },
    [commit],
  );

  const isFavorite = useCallback((id: string): boolean => {
    if (typeof id !== 'string' || !id) return false;
    return stateRef.current.entries.some((entry) => entry.comp && entry.comp.id === id);
  }, []);

  const getFavoriteEntry = useCallback((id: string): FavoriteEntry | null => {
    if (typeof id !== 'string' || !id) return null;
    return (
      stateRef.current.entries.find((entry) => entry.comp && entry.comp.id === id) ?? null
    );
  }, []);

  const toggleFavorite = useCallback(
    async (comp: Comp): Promise<ToggleFavoriteResult> => {
      if (!isCompLike(comp)) throw new Error(INVALID_COMP_MESSAGE);
      if (!stateRef.current.loaded) await loadFavorites();
      if (isFavorite(comp.id)) {
        const favorites = await removeFavorite(comp.id);
        return { favorited: false, favorites };
      }
      const favorites = await saveFavorite(comp);
      return { favorited: true, favorites };
    },
    [isFavorite, loadFavorites, removeFavorite, saveFavorite],
  );

  const value = useMemo<FavoritesContextValue>(
    () => ({
      entries: state.entries,
      loaded: state.loaded,
      loading: state.loading,
      error: state.error,
      loadFavorites,
      saveFavorite,
      removeFavorite,
      toggleFavorite,
      isFavorite,
      getFavoriteEntry,
    }),
    [
      state.entries,
      state.loaded,
      state.loading,
      state.error,
      loadFavorites,
      saveFavorite,
      removeFavorite,
      toggleFavorite,
      isFavorite,
      getFavoriteEntry,
    ],
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error('useFavorites 必须在 FavoritesProvider 内使用');
  return ctx;
}
