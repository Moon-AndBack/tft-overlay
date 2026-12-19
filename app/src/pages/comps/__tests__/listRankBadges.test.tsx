import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { flush, makeComp, makeCompsResponse, renderComps } from './helpers';

vi.mock('../../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api')>();
  return {
    ...actual,
    comps: vi.fn(),
    compDetail: vi.fn(),
    champions: vi.fn(),
    favoritesList: vi.fn(),
    favoritesSave: vi.fn(),
    favoritesRemove: vi.fn(),
  };
});

const compsMock = vi.mocked(api.comps);
const championsMock = vi.mocked(api.champions);
const listMock = vi.mocked(api.favoritesList);

beforeEach(() => {
  vi.resetAllMocks();
  dataCache.clearCache();
  listMock.mockResolvedValue({ favorites: [] });
  championsMock.mockResolvedValue({
    champions: [],
    meta: { patch: '19.2', version: '19.2', region: 'global', updatedAt: '2026-12-17T00:00:00.000Z' },
    cache: { fromCache: false, cachedAt: null },
  });
});

afterEach(() => {
  document.body.classList.remove('has-compare-bar');
});

describe('CompsPage 列表：组内排行与需求徽章', () => {
  it('同 Tier 组内按 rank 升序（对齐 op.gg #1,#2,#3…），rank<=0 排最后并保持源顺序', async () => {
    const comps = [
      makeComp({ id: 's3', name: 'S3阵', tier: 'S', rank: 3 }),
      makeComp({ id: 's0', name: 'S0阵', tier: 'S', rank: 0 }),
      makeComp({ id: 's1', name: 'S1阵', tier: 'S', rank: 1 }),
      makeComp({ id: 's-neg', name: 'S负阵', tier: 'S', rank: -2 }),
      makeComp({ id: 's2', name: 'S2阵', tier: 'S', rank: 2 }),
      makeComp({ id: 'a2', name: 'A2阵', tier: 'A', rank: 2 }),
      makeComp({ id: 'a1', name: 'A1阵', tier: 'A', rank: 1 }),
    ];
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    const { container } = renderComps();
    await flush();

    const ids = (tier: string) =>
      Array.from(container.querySelectorAll(`.tier-group[data-tier="${tier}"] .comp-card`)).map((el) =>
        el.getAttribute('data-comp-id'),
      );
    expect(ids('S')).toEqual(['s1', 's2', 's3', 's0', 's-neg']);
    expect(ids('A')).toEqual(['a1', 'a2']);
    // S 组卡片的排名标签按 #1,#2,#3 顺序出现；无效 rank 不渲染 #N 标签
    const ranks = Array.from(
      container.querySelectorAll('.tier-group[data-tier="S"] .comp-tags .tag-rank'),
    ).map((el) => el.textContent);
    expect(ranks).toEqual(['#1', '#2', '#3']);
  });

  it('需求徽章：卡片展示英雄强化/必备纹章，搜索支持徽章名，无徽章不渲染占位', async () => {
    const comps = [
      makeComp({
        id: 'sett',
        name: '心之钢 瑟提',
        tier: 'S',
        rank: 1,
        requirementBadges: [
          {
            type: 'augment',
            key: 'DA_Sett19_HeroAugment',
            name: '爆梗重拳',
            imageUrl: 'https://img.test/aug.png',
            description: '获得1个【瑟提】。',
          },
        ],
      }),
      makeComp({
        id: 'ocean',
        name: '海之歌 塔莉垭',
        tier: 'S',
        rank: 2,
        requirementBadges: [
          {
            type: 'emblem',
            key: 'DA_Oceansong19_Emblem',
            name: '海之歌纹章',
            imageUrl: 'https://img.test/emblem.svg',
            description: '携带者获得【海之歌】羁绊。',
          },
        ],
      }),
      makeComp({ id: 'plain', name: '无徽章阵', tier: 'A', rank: 3 }),
    ];
    compsMock.mockResolvedValue(makeCompsResponse(comps));
    const { container } = renderComps();
    await flush();

    const settCard = container.querySelector('.comp-card[data-comp-id="sett"]');
    expect(settCard?.querySelector('.req-badge-text')?.textContent).toBe('英雄强化 · 爆梗重拳');
    expect(settCard?.querySelector('.req-badge')).toHaveAttribute('title', '获得1个【瑟提】。');
    const oceanCard = container.querySelector('.comp-card[data-comp-id="ocean"]');
    expect(oceanCard?.querySelector('.req-badge-text')?.textContent).toBe('必备：海之歌纹章');
    expect(oceanCard?.querySelector('.req-badge')).toHaveAttribute('title', '携带者获得【海之歌】羁绊。');
    expect(container.querySelector('.comp-card[data-comp-id="plain"] .req-badges')).toBeNull();

    fireEvent.change(screen.getByRole('searchbox', { name: '搜索阵容' }), {
      target: { value: '爆梗' },
    });
    await waitFor(
      () => {
        expect(container.querySelectorAll('.comp-card')).toHaveLength(1);
      },
      { timeout: 1500 },
    );
    expect(container.querySelector('.comp-card')).toHaveAttribute('data-comp-id', 'sett');
    expect(container.querySelector('.list-summary')).toHaveTextContent(
      '筛选出 1 / 3 个阵容 · 关键词「爆梗」',
    );
  });
});
