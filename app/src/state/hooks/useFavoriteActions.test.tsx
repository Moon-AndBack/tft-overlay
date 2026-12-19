import { act, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comp, FavoritesResponse } from '../../types';
import { favoritesList, favoritesRemove, favoritesSave } from '../../api';
import { FavoritesProvider, useFavorites } from '../favorites/FavoritesProvider';
import { ToastProvider } from '../toast/ToastProvider';
import { useFavoriteActions } from './useFavoriteActions';

vi.mock('../../api', () => ({
  favoritesList: vi.fn(),
  favoritesSave: vi.fn(),
  favoritesRemove: vi.fn(),
}));

const listMock = vi.mocked(favoritesList);
const saveMock = vi.mocked(favoritesSave);
const removeMock = vi.mocked(favoritesRemove);

const comp: Comp = JSON.parse(
  JSON.stringify({ id: 'deck-a', name: '阵容 A', stats: {}, units: [], traits: [] }),
);

function wrapper({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <FavoritesProvider>{children}</FavoritesProvider>
    </ToastProvider>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useFavoriteActions', () => {
  it('toggleFavorite 成功/取消收藏的 toast 文案与样式', async () => {
    listMock.mockResolvedValueOnce({ favorites: [] });
    saveMock.mockResolvedValueOnce({ favorites: [{ comp, savedAt: 't' }] });
    const { result } = renderHook(
      () => ({ actions: useFavoriteActions(), favorites: useFavorites() }),
      { wrapper },
    );

    await act(async () => {
      await result.current.actions.toggleFavorite(comp);
    });
    expect(result.current.favorites.isFavorite('deck-a')).toBe(true);
    expect(result.current.actions.busyIds.size).toBe(0);
    const savedToast = screen.getByText('已收藏阵容');
    expect(savedToast).toHaveClass('toast-success');

    removeMock.mockResolvedValueOnce({ favorites: [] });
    await act(async () => {
      await result.current.actions.toggleFavorite(comp);
    });
    expect(result.current.favorites.isFavorite('deck-a')).toBe(false);
    const removedToast = screen.getByText('已取消收藏');
    expect(removedToast).toHaveClass('toast-info');
  });

  it('toggleFavorite 失败提示「收藏操作失败：…」', async () => {
    listMock.mockResolvedValueOnce({ favorites: [] });
    saveMock.mockRejectedValueOnce(new Error('写入失败'));
    const { result } = renderHook(() => useFavoriteActions(), { wrapper });
    await act(async () => {
      await result.current.toggleFavorite(comp);
    });
    const toast = screen.getByText('收藏操作失败：写入失败');
    expect(toast).toHaveClass('toast-error');
    expect(result.current.busyIds.size).toBe(0);
  });

  it('busyIds 防重入：请求期间忽略同一 id 的重复操作', async () => {
    listMock.mockResolvedValueOnce({ favorites: [] });
    const pending = deferred<FavoritesResponse>();
    saveMock.mockReturnValueOnce(pending.promise);
    const { result } = renderHook(
      () => ({ actions: useFavoriteActions(), favorites: useFavorites() }),
      { wrapper },
    );
    await act(async () => {
      await result.current.favorites.loadFavorites();
    });

    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = result.current.actions.toggleFavorite(comp);
    });
    expect(result.current.actions.busyIds.has('deck-a')).toBe(true);
    expect(result.current.actions.busyIds.size).toBe(1);

    await act(async () => {
      await result.current.actions.toggleFavorite(comp);
    });
    expect(saveMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ favorites: [{ comp, savedAt: 't' }] });
      await running;
    });
    expect(result.current.actions.busyIds.size).toBe(0);
    expect(screen.getAllByText('已收藏阵容')).toHaveLength(1);
  });

  it('removeFavorite 成功/失败 toast', async () => {
    listMock.mockResolvedValueOnce({ favorites: [] });
    saveMock.mockResolvedValueOnce({ favorites: [{ comp, savedAt: 't' }] });
    const { result } = renderHook(
      () => ({ actions: useFavoriteActions(), favorites: useFavorites() }),
      { wrapper },
    );
    await act(async () => {
      await result.current.favorites.loadFavorites();
    });
    await act(async () => {
      await result.current.actions.toggleFavorite(comp);
    });

    removeMock.mockRejectedValueOnce(new Error('删不掉'));
    await act(async () => {
      await result.current.actions.removeFavorite('deck-a');
    });
    expect(screen.getByText('移除收藏失败：删不掉')).toHaveClass('toast-error');
    expect(result.current.favorites.isFavorite('deck-a')).toBe(true);

    removeMock.mockResolvedValueOnce({ favorites: [] });
    await act(async () => {
      await result.current.actions.removeFavorite('deck-a');
    });
    expect(screen.getByText('已移除收藏')).toHaveClass('toast-info');
    expect(result.current.favorites.isFavorite('deck-a')).toBe(false);
    expect(result.current.actions.busyIds.size).toBe(0);
  });
});
