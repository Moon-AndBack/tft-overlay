import { act, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { ChampionsResponse } from '../../../types';
import { dataCache } from '../../../lib/dataCache';
import { deferred, flush, makeCompsResponse, makeSampleComps, renderComps } from './helpers';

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

function championsResponse(): ChampionsResponse {
  return {
    champions: [
      {
        key: 'U_AHRI',
        name: '阿狸',
        cost: 4,
        imageUrl: '',
        traits: [],
        stats: { totalCount: 0, winCount: 0, top4Count: 0, avgPlacement: 0, winRate: 0, top4Rate: 0 },
        ability: { name: '欺诈宝珠', description: '造成 %i:scaleAP% 伤害', imageUrl: '' },
        role: '',
        unlock: [],
      },
    ],
    meta: { patch: '19.2', version: '19.2', region: 'global', updatedAt: '2026-12-17T00:00:00.000Z' },
    cache: { fromCache: false, cachedAt: null },
  };
}

function ahriAvatar(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('.unit-avatar[title^="阿狸"]');
  if (!el) throw new Error('未找到阿狸头像');
  return el;
}

beforeEach(() => {
  vi.resetAllMocks();
  dataCache.clearCache();
  listMock.mockResolvedValue({ favorites: [] });
  compsMock.mockResolvedValue(makeCompsResponse(makeSampleComps()));
});

describe('CompsPage 英雄技能 tooltip 静默预热', () => {
  it('挂载时静默拉取当前 region 英雄列表，完成后触发重渲染并追加技能段（清洗描述）', async () => {
    const pending = deferred<ChampionsResponse>();
    championsMock.mockReturnValueOnce(pending.promise);
    const { container } = renderComps();
    await flush();
    expect(championsMock).toHaveBeenCalledWith({ region: 'global' });
    expect(championsMock).toHaveBeenCalledTimes(1);
    expect(ahriAvatar(container)).toHaveAttribute('title', '阿狸 · 核心 · 2星');

    await act(async () => {
      pending.resolve(championsResponse());
      await pending.promise;
    });
    await flush();

    expect(dataCache.lookupChampion('U_AHRI')?.ability.name).toBe('欺诈宝珠');
    expect(ahriAvatar(container)).toHaveAttribute(
      'title',
      '阿狸 · 核心 · 2星\n技能：欺诈宝珠\n造成 （法强加成） 伤害',
    );
  });

  it('后台英雄列表失败静默（不弹 toast），阵容列表正常展示且不追加技能段', async () => {
    championsMock.mockRejectedValueOnce(new Error('英雄预热失败'));
    const { container } = renderComps();
    await flush();

    expect(championsMock).toHaveBeenCalledWith({ region: 'global' });
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
    expect(ahriAvatar(container)).toHaveAttribute('title', '阿狸 · 核心 · 2星');
    const toastText = document.querySelector('#toast-root')?.textContent ?? '';
    expect(toastText).not.toContain('英雄预热失败');
    expect(toastText).not.toContain('加载英雄失败');
  });
});
