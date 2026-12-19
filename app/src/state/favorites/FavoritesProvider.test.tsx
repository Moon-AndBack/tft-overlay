import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comp, FavoriteEntry, FavoritesResponse } from '../../types';
import { favoritesList, favoritesRemove, favoritesSave } from '../../api';
import { FavoritesProvider, useFavorites } from './FavoritesProvider';

vi.mock('../../api', () => ({
  favoritesList: vi.fn(),
  favoritesSave: vi.fn(),
  favoritesRemove: vi.fn(),
}));

const listMock = vi.mocked(favoritesList);
const saveMock = vi.mocked(favoritesSave);
const removeMock = vi.mocked(favoritesRemove);

const compA: Comp = JSON.parse(
  JSON.stringify({ id: 'deck-a', name: '阵容 A', stats: {}, units: [], traits: [] }),
);
const compB: Comp = JSON.parse(
  JSON.stringify({ id: 'deck-b', name: '阵容 B', stats: {}, units: [], traits: [] }),
);

function wrapper({ children }: { children: ReactNode }) {
  return <FavoritesProvider>{children}</FavoritesProvider>;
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
  listMock.mockReset();
  saveMock.mockReset();
  removeMock.mockReset();
});

describe('FavoritesProvider', () => {
  it('loadFavorites 成功：sanitize 脏数据并更新状态，已加载后非 force 不再请求', async () => {
    const dirty: FavoritesResponse = JSON.parse(
      JSON.stringify({
        favorites: [
          { comp: { ...compA, id: 'deck-a' }, savedAt: '2026-12-17T08:00:00.000Z' },
          { comp: { ...compA, id: '' }, savedAt: 'x' },
          { comp: { ...compA, id: 123 }, savedAt: 'x' },
          { comp: null, savedAt: 'x' },
          null,
          { comp: { ...compB, id: 'deck-b' }, savedAt: 123 },
        ],
      }),
    );
    listMock.mockResolvedValueOnce(dirty);

    const { result } = renderHook(() => useFavorites(), { wrapper });
    expect(result.current.entries).toEqual([]);
    expect(result.current.loaded).toBe(false);

    let loaded: FavoriteEntry[] = [];
    await act(async () => {
      loaded = await result.current.loadFavorites();
    });
    expect(listMock).toHaveBeenCalledTimes(1);
    expect(loaded).toEqual([
      { comp: expect.objectContaining({ id: 'deck-a' }), savedAt: '2026-12-17T08:00:00.000Z' },
      { comp: expect.objectContaining({ id: 'deck-b' }), savedAt: '' },
    ]);
    expect(result.current.loaded).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.isFavorite('deck-a')).toBe(true);
    expect(result.current.isFavorite('missing')).toBe(false);
    expect(result.current.getFavoriteEntry('deck-b')?.savedAt).toBe('');
    expect(result.current.getFavoriteEntry('missing')).toBeNull();

    await act(async () => {
      const again = await result.current.loadFavorites();
      expect(again).toHaveLength(2);
    });
    expect(listMock).toHaveBeenCalledTimes(1);
  });

  it('loadFavorites 并发去重；force 强制重新请求', async () => {
    const first = deferred<FavoritesResponse>();
    listMock.mockReturnValueOnce(first.promise);
    const { result } = renderHook(() => useFavorites(), { wrapper });

    let p1: Promise<FavoriteEntry[]> | null = null;
    let p2: Promise<FavoriteEntry[]> | null = null;
    act(() => {
      p1 = result.current.loadFavorites();
      p2 = result.current.loadFavorites();
    });
    expect(listMock).toHaveBeenCalledTimes(1);
    expect(p2).toBe(p1);
    expect(result.current.loading).toBe(true);

    await act(async () => {
      first.resolve({ favorites: [{ comp: compA, savedAt: 't1' }] });
      await p1;
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.entries).toHaveLength(1);

    listMock.mockResolvedValueOnce({ favorites: [] });
    await act(async () => {
      await result.current.loadFavorites({ force: true });
    });
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(result.current.entries).toEqual([]);
  });

  it('loadFavorites 失败：置 error / loaded=false 并 rethrow；之后可重试', async () => {
    listMock.mockRejectedValueOnce(new Error('磁盘读取失败'));
    const { result } = renderHook(() => useFavorites(), { wrapper });
    await act(async () => {
      await expect(result.current.loadFavorites()).rejects.toThrow('磁盘读取失败');
    });
    expect(result.current.error).toBe('磁盘读取失败');
    expect(result.current.loaded).toBe(false);
    expect(result.current.loading).toBe(false);

    listMock.mockResolvedValueOnce({ favorites: [{ comp: compA, savedAt: 't' }] });
    await act(async () => {
      await result.current.loadFavorites();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.loaded).toBe(true);
    expect(result.current.entries).toHaveLength(1);
  });

  it('saveFavorite 校验 comp 并更新列表', async () => {
    const invalidComp: Comp = JSON.parse('{}');
    const emptyIdComp: Comp = JSON.parse('{"id":""}');
    const { result } = renderHook(() => useFavorites(), { wrapper });
    await expect(result.current.saveFavorite(invalidComp)).rejects.toThrow(
      '阵容缺少有效 id，无法收藏',
    );
    await expect(result.current.saveFavorite(emptyIdComp)).rejects.toThrow(
      '阵容缺少有效 id，无法收藏',
    );
    expect(saveMock).not.toHaveBeenCalled();

    saveMock.mockResolvedValueOnce({ favorites: [{ comp: compA, savedAt: 's1' }] });
    let saved: FavoriteEntry[] = [];
    await act(async () => {
      saved = await result.current.saveFavorite(compA);
    });
    expect(saveMock).toHaveBeenCalledWith(compA);
    expect(saved).toEqual([{ comp: compA, savedAt: 's1' }]);
    expect(result.current.loaded).toBe(true);
    expect(result.current.entries).toEqual([{ comp: compA, savedAt: 's1' }]);
  });

  it('removeFavorite 空 id 直接返回；有效 id 调用接口并更新列表', async () => {
    saveMock.mockResolvedValueOnce({ favorites: [{ comp: compA, savedAt: 's1' }] });
    const { result } = renderHook(() => useFavorites(), { wrapper });
    await act(async () => {
      await result.current.saveFavorite(compA);
    });

    let unchanged: FavoriteEntry[] = [];
    await act(async () => {
      unchanged = await result.current.removeFavorite('');
    });
    expect(unchanged).toHaveLength(1);
    expect(removeMock).not.toHaveBeenCalled();

    removeMock.mockResolvedValueOnce({ favorites: [] });
    await act(async () => {
      await result.current.removeFavorite(compA.id);
    });
    expect(removeMock).toHaveBeenCalledWith('deck-a');
    expect(result.current.entries).toEqual([]);
    expect(result.current.loaded).toBe(true);
  });

  it('toggleFavorite：未加载先拉取；未收藏则保存，已收藏则移除', async () => {
    listMock.mockResolvedValueOnce({ favorites: [] });
    saveMock.mockResolvedValueOnce({ favorites: [{ comp: compA, savedAt: 's1' }] });
    const { result } = renderHook(() => useFavorites(), { wrapper });

    let first: { favorited: boolean; favorites: FavoriteEntry[] } | null = null;
    await act(async () => {
      first = await result.current.toggleFavorite(compA);
    });
    expect(listMock).toHaveBeenCalledTimes(1);
    expect(saveMock).toHaveBeenCalledWith(compA);
    expect(first).toEqual({ favorited: true, favorites: [{ comp: compA, savedAt: 's1' }] });

    removeMock.mockResolvedValueOnce({ favorites: [] });
    let second: { favorited: boolean; favorites: FavoriteEntry[] } | null = null;
    await act(async () => {
      second = await result.current.toggleFavorite(compA);
    });
    expect(removeMock).toHaveBeenCalledWith('deck-a');
    expect(second).toEqual({ favorited: false, favorites: [] });
    expect(result.current.isFavorite('deck-a')).toBe(false);

    const invalidComp: Comp = JSON.parse('null');
    await expect(result.current.toggleFavorite(invalidComp)).rejects.toThrow(
      '阵容缺少有效 id，无法收藏',
    );
  });
});
