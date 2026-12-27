import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import {
  flush,
  makeComp,
  makeCompsResponse,
  makeDetailResponse,
  makeUnit,
  renderComps,
} from './helpers';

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
const compDetailMock = vi.mocked(api.compDetail);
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

describe('CompsPage 详情扩展分节', () => {
  it('渲染变体/适配/纹章/散件/神器/过渡/装备优先级/推荐强化符文', async () => {
    const comp = makeComp({ id: 'comp-extra', name: '扩展阵容' });
    compsMock.mockResolvedValue(makeCompsResponse([comp]));
    compDetailMock.mockResolvedValue(
      makeDetailResponse(comp, {
        variants: [
          {
            id: 'v1',
            sourceKind: 'base',
            label: '基础阵容',
            level: 9,
            share: 0.42,
            count: 1200,
            avgPlacement: 4.01,
            units: [makeUnit({ key: 'A1', name: '盖伦' })],
            addedUnits: [makeUnit({ key: 'A2', name: '阿狸' })],
            removedUnits: [makeUnit({ key: 'A3', name: '露露' })],
          },
        ],
        situationalUnits: [
          { unit: makeUnit({ key: 'S1', name: '瑟提' }), share: 0.18, count: 220, avgPlacement: 3.98 },
        ],
        emblems: [
          {
            items: [{ key: 'E1', name: '斗士纹章', imageUrl: 'https://img.test/e1.png' }],
            share: 0.33,
            count: 500,
            avgPlacement: 3.77,
            delta: -0.21,
          },
        ],
        coreComponents: [{ item: { key: 'C1', name: '反曲之弓', imageUrl: 'https://img.test/c1.png' }, copies: 3 }],
        artifacts: [
          {
            item: { key: 'AR1', name: '黎明圣盾', imageUrl: 'https://img.test/ar1.png' },
            unit: makeUnit({ key: 'ARU', name: '蕾欧娜' }),
            holdRate: 0.51,
            count: 80,
            avgPlacement: 3.66,
            necessity: 0.72,
            delta: -0.35,
          },
        ],
        timeline: {
          available: true,
          count: 999,
          levels: [
            {
              level: 7,
              stage: '4-1',
              count: 300,
              averageRolls: 12.5,
              roundWinRate: 0.58,
              units: [{ unit: makeUnit({ key: 'T1', name: '盖伦' }), appearanceRate: 0.9 }],
            },
          ],
        },
        itemPriority: [
          {
            unit: makeUnit({ key: 'P1', name: '阿狸' }),
            count: 888,
            core: [{ item: { key: 'I1', name: '蓝霸符', imageUrl: 'https://img.test/i1.png' }, delta: -0.12, holdRate: 0.44, count: 321, avgPlacement: 3.88 }],
            important: [],
            optional: [],
            artifact: [],
            radiant: [],
          },
        ],
        recommendedAugments: {
          silver: [{ name: '银色符文', key: 'AS', avgPlacement: 4.2, count: 50, share: 0.1, delta: -0.05, imageUrl: 'https://img.test/as.png' }],
          gold: [{ name: '金色符文', key: 'AG', avgPlacement: 3.9 }],
          prismatic: [],
        },
      }),
    );

    renderComps();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: '扩展阵容，点击查看详情' }));
    await flush();

    expect(screen.getByRole('heading', { level: 3, name: '最终阵容变体' })).toBeInTheDocument();
    expect(screen.getByText('基础阵容')).toBeInTheDocument();
    expect(screen.getByText('占比 42.0%')).toBeInTheDocument();
    expect(screen.getAllByText('局数 1200').length).toBeGreaterThan(0);
    expect(screen.getByText('新增单位')).toBeInTheDocument();
    expect(screen.getByText('移除单位')).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: '视情况选择' })).toBeInTheDocument();
    expect(screen.getByText('瑟提')).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: '阵容纹章' })).toBeInTheDocument();
    expect(screen.getByText('斗士纹章')).toBeInTheDocument();
    expect(screen.getByText('名次Δ -0.21')).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: '核心基础装备' })).toBeInTheDocument();
    expect(screen.getByText('反曲之弓')).toBeInTheDocument();
    expect(screen.getByText('x3')).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: '阵容神器' })).toBeInTheDocument();
    expect(screen.getByText('黎明圣盾')).toBeInTheDocument();
    expect(screen.getByText('推荐持有：蕾欧娜')).toBeInTheDocument();
    expect(screen.getByText('必要度 72.0%')).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: '过渡' })).toBeInTheDocument();
    expect(screen.getByText('4-1')).toBeInTheDocument();
    expect(screen.getByText('平均刷新 12.5')).toBeInTheDocument();
    expect(screen.getByText('回合胜率 58.0%')).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: '装备优先级' })).toBeInTheDocument();
    expect(screen.getByText('蓝霸符')).toBeInTheDocument();
    expect(screen.getByText(/名次Δ -0\.12 · 持有率 44\.0%/)).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: '推荐强化符文' })).toBeInTheDocument();
    expect(screen.getByText('银色符文')).toBeInTheDocument();
    expect(screen.getByText('金色符文')).toBeInTheDocument();
    expect(screen.queryByText('棱彩')).not.toBeInTheDocument();
  });

  it('缺少扩展数据时不渲染新增分节且不报错', async () => {
    const comp = makeComp({ id: 'comp-empty', name: '空扩展阵容' });
    compsMock.mockResolvedValue(makeCompsResponse([comp]));
    compDetailMock.mockResolvedValue(makeDetailResponse(comp, {
      variants: [],
      situationalUnits: [],
      emblems: [],
      coreComponents: [],
      artifacts: [],
      timeline: { available: false, levels: [] },
      itemPriority: [],
      recommendedAugments: { silver: [], gold: [], prismatic: [] },
    }));

    renderComps();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: '空扩展阵容，点击查看详情' }));
    await flush();

    expect(screen.getByRole('heading', { level: 3, name: '羁绊' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '最终阵容变体' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '视情况选择' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '阵容纹章' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '核心基础装备' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '阵容神器' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '过渡' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '装备优先级' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '推荐强化符文' })).not.toBeInTheDocument();
  });
});
