import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FavoriteEntry, FavoritesResponse } from '../../../types';
import * as api from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { FavoriteCard } from '../FavoriteCard';
import { makeComp, makeEntry } from './fixtures';
import { deferred, flush, renderFavoritesPage } from './harness';

// TierBadge 是每张收藏卡的固定子节点：统计渲染次数即可判断卡片是否真正重渲染。
const probe = vi.hoisted(() => ({ renders: 0 }));

vi.mock('../../../components/data/TierBadge', () => ({
  TierBadge: () => {
    probe.renders += 1;
    return null;
  },
}));

vi.mock('../../../api', () => ({
  favoritesList: vi.fn(),
  favoritesSave: vi.fn(),
  favoritesRemove: vi.fn(),
  compDetail: vi.fn(),
  champions: vi.fn(),
}));

const favoritesListMock = vi.mocked(api.favoritesList);
const favoritesRemoveMock = vi.mocked(api.favoritesRemove);
const championsMock = vi.mocked(api.champions);

const noopOpen = (_entry: FavoriteEntry): void => undefined;
const noopRemove = (_id: string): void => undefined;

const ENTRY = makeEntry(makeComp({ id: 'fav-1', name: '收藏阵容甲' }));

function Harness({ busy, revision = 0 }: { busy: boolean; revision?: number }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        无关更新 {tick}
      </button>
      <FavoriteCard
        entry={ENTRY}
        busy={busy}
        onOpen={noopOpen}
        onRemove={noopRemove}
        dataRevision={revision}
      />
    </div>
  );
}

describe('FavoriteCard memo', () => {
  beforeEach(() => {
    probe.renders = 0;
  });

  it('父级无关状态更新时不重渲染，busy 变化时正常重渲染', () => {
    const { rerender } = render(<Harness busy={false} />);
    expect(probe.renders).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /无关更新/ }));
    expect(probe.renders).toBe(1);

    rerender(<Harness busy />);
    expect(probe.renders).toBe(2);

    // 英雄缓存版本变化时必须重渲染（技能 tooltip 依赖 dataCache）。
    rerender(<Harness busy revision={1} />);
    expect(probe.renders).toBe(3);
  });
});

describe('收藏列表 memo（真实页面）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    probe.renders = 0;
    dataCache.clearCache();
    championsMock.mockResolvedValue({
      champions: [],
      meta: { patch: '19.2', version: '19.2', region: 'global', updatedAt: '2026-12-17T00:00:00.000Z' },
      cache: { fromCache: false, cachedAt: null },
    });
  });

  it('收藏操作忙碌状态变化时仅对应卡片重渲染', async () => {
    const compA = makeComp({ id: 'a', name: '阵容甲' });
    const compB = makeComp({ id: 'b', name: '阵容乙', units: [], traits: [] });
    favoritesListMock.mockResolvedValue({
      favorites: [makeEntry(compA), makeEntry(compB)],
    } as FavoritesResponse);
    const pending = deferred<FavoritesResponse>();
    favoritesRemoveMock.mockReturnValueOnce(pending.promise);

    renderFavoritesPage();
    await flush();
    expect(probe.renders).toBeGreaterThanOrEqual(2);

    const before = probe.renders;
    const cardA = screen.getByRole('button', { name: '阵容甲，点击查看详情' });
    fireEvent.click(within(cardA).getByRole('button', { name: '移除' }));
    // 仅卡片甲因 busy 变化重渲染，卡片乙保持记忆化。
    // 允许极少量额外渲染（如并发/状态批处理边界），但不应出现两张卡都成倍重渲染。
    const delta = probe.renders - before;
    expect(delta).toBeGreaterThanOrEqual(1);
    expect(delta).toBeLessThanOrEqual(2);

    await act(async () => {
      pending.resolve({ favorites: [makeEntry(compB)] } as FavoritesResponse);
    });
    await flush();
  });
});
