/**
 * 收藏操作 hook：按 comp.id 防重入 + toast 文案对齐旧 comps.js / favorites.js。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Comp } from '../../types';
import { errorMessage } from '../../api/errors';
import { useFavorites } from '../favorites/FavoritesProvider';
import { useToast } from '../toast/ToastProvider';

export interface FavoriteActionsResult {
  busyIds: ReadonlySet<string>;
  toggleFavorite: (comp: Comp) => Promise<void>;
  removeFavorite: (id: string) => Promise<void>;
}

export function useFavoriteActions(): FavoriteActionsResult {
  const favorites = useFavorites();
  const toast = useToast();
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const busyRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const syncBusy = useCallback((): void => {
    if (mountedRef.current) setBusyIds(new Set(busyRef.current));
  }, []);

  const toggleFavorite = useCallback(
    async (comp: Comp): Promise<void> => {
      const rawId: unknown = comp && typeof comp === 'object' ? Reflect.get(comp, 'id') : '';
      const id = typeof rawId === 'string' ? rawId : '';
      if (!id || busyRef.current.has(id)) return;
      busyRef.current.add(id);
      syncBusy();
      try {
        const res = await favorites.toggleFavorite(comp);
        if (mountedRef.current) {
          toast(
            res.favorited ? '已收藏阵容' : '已取消收藏',
            res.favorited ? 'success' : 'info',
            1800,
          );
        }
      } catch (err) {
        if (mountedRef.current) {
          toast('收藏操作失败：' + errorMessage(err), 'error', 3400);
        }
      } finally {
        busyRef.current.delete(id);
        syncBusy();
      }
    },
    [favorites, syncBusy, toast],
  );

  const removeFavorite = useCallback(
    async (id: string): Promise<void> => {
      if (typeof id !== 'string' || !id || busyRef.current.has(id)) return;
      busyRef.current.add(id);
      syncBusy();
      try {
        await favorites.removeFavorite(id);
        if (mountedRef.current) toast('已移除收藏', 'info', 1800);
      } catch (err) {
        if (mountedRef.current) {
          toast('移除收藏失败：' + errorMessage(err), 'error', 3200);
        }
      } finally {
        busyRef.current.delete(id);
        syncBusy();
      }
    },
    [favorites, syncBusy, toast],
  );

  return { busyIds, toggleFavorite, removeFavorite };
}
