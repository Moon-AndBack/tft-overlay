import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { Comp, FavoritesResponse } from '../types';
import { favoritesList, favoritesRemove, favoritesSave } from './favorites';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const invokeMock = vi.mocked(tauriInvoke);

const sampleComp: Comp = {
  id: 'deck-1',
  name: '测试阵容',
  tier: 'S',
  rank: 1,
  stats: {
    avgPlacement: 3.9,
    winRate: 0.12,
    top2Rate: 0.2,
    top4Rate: 0.5,
    pickRate: 0.1,
    count: 1000,
    score: 90,
  },
  cost: 24,
  level: 9,
  isReroll: false,
  difficulty: 2,
  teamCode: '',
  units: [],
  flexUnits: [],
  traits: [],
  requirementBadges: [],
};

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue({ favorites: [] } satisfies FavoritesResponse);
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
});

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('favorites api', () => {
  it('favoritesList 无参数调用', async () => {
    await favoritesList();
    expect(invokeMock).toHaveBeenLastCalledWith('favorites_list');
  });

  it('favoritesSave 传 { comp }', async () => {
    await favoritesSave(sampleComp);
    expect(invokeMock).toHaveBeenLastCalledWith('favorites_save', { comp: sampleComp });
  });

  it('favoritesRemove 字符串原样传 id，非字符串降级为空串', async () => {
    await favoritesRemove('deck-1');
    expect(invokeMock).toHaveBeenLastCalledWith('favorites_remove', { id: 'deck-1' });

    const badId: string = JSON.parse('123');
    await favoritesRemove(badId);
    expect(invokeMock).toHaveBeenLastCalledWith('favorites_remove', { id: '' });
  });
});
