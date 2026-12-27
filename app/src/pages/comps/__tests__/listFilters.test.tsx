import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { CompsMeta } from '../../../types';
import { dataCache } from '../../../lib/dataCache';
import { chooseOption, selectOptions, selectValue } from '../../../test/select';
import {
  META,
  flush,
  makeComp,
  makeCompsResponse,
  makeSampleComps,
  makeUnit,
  parseAttr,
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

const PATCH_META: CompsMeta = {
  ...META,
  patches: [
    { patch: '19.2', version: '19.2', runId: 'run-2', active: true },
    { patch: '19.1', version: '19.1c', runId: 'run-1', active: false },
  ],
};

describe('CompsPage 列表：补丁版本下拉', () => {
  it('选项来自 meta.patches（首项最新、跳过 active）；选历史补丁传 version/runId，切回最新恢复默认参数', async () => {
    compsMock.mockResolvedValue(makeCompsResponse(makeSampleComps(), PATCH_META));
    renderComps();
    await flush();

    expect(selectOptions('补丁版本').map((o) => [o.value, o.label])).toEqual([
      ['', '最新补丁'],
      ['run-1', '19.1'],
    ]);
    expect(selectValue('补丁版本')).toBe('');

    chooseOption('补丁版本', '19.1');
    await flush();
    expect(compsMock).toHaveBeenLastCalledWith({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
      version: '19.1c',
      runId: 'run-1',
    });
    expect(parseAttr(screen.getByTestId('filters-probe'), 'data-filters')).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
      version: '19.1c',
      runId: 'run-1',
    });
    expect(selectValue('补丁版本')).toBe('run-1');

    chooseOption('补丁版本', '最新补丁');
    await flush();
    expect(compsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(parseAttr(screen.getByTestId('filters-probe'), 'data-filters')).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
    });
  });
});

describe('CompsPage 列表：搜索按钮与纹章勾选框', () => {
  it('搜索按钮立即应用当前搜索词（不等 140ms 防抖）', async () => {
    compsMock.mockResolvedValue(makeCompsResponse(makeSampleComps()));
    const { container } = renderComps();
    await flush();
    const search = screen.getByRole('searchbox', { name: '搜索阵容' });

    fireEvent.change(search, { target: { value: '阿狸' } });
    // 防抖未到：列表尚未过滤
    expect(screen.getByRole('button', { name: '战士盖伦阵，点击查看详情' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '搜索' }));
    expect(screen.queryByRole('button', { name: '战士盖伦阵，点击查看详情' })).toBeNull();
    expect(screen.getByRole('button', { name: '法师阿狸阵，点击查看详情' })).toBeInTheDocument();
    expect(container.querySelector('.list-summary')).toHaveTextContent(
      '筛选出 1 / 3 个阵容 · 关键词「阿狸」',
    );
  });

  it('纹章默认勾选不过滤；取消勾选隐藏含纹章装备的阵容并提示，重新勾选恢复', async () => {
    const withEmblem = [
      makeComp({
        id: 'emb',
        name: '纹章阵',
        units: [makeUnit({ items: [{ key: 'I1', name: '海之歌纹章', imageUrl: '' }] })],
      }),
      ...makeSampleComps(),
    ];
    compsMock.mockResolvedValue(makeCompsResponse(withEmblem));
    const { container } = renderComps();
    await flush();

    const check = screen.getByRole('checkbox', { name: '纹章' });
    expect(check).toBeChecked();
    expect(screen.getByRole('button', { name: '纹章阵，点击查看详情' })).toBeInTheDocument();

    fireEvent.click(check);
    expect(check).not.toBeChecked();
    expect(screen.queryByRole('button', { name: '纹章阵，点击查看详情' })).toBeNull();
    expect(container.querySelector('.list-summary')).toHaveTextContent('已隐藏 1 个带纹章阵容');

    fireEvent.click(check);
    expect(check).toBeChecked();
    expect(screen.getByRole('button', { name: '纹章阵，点击查看详情' })).toBeInTheDocument();
  });

  it('全部阵容都带纹章时取消勾选显示空态，可从空态恢复', async () => {
    const onlyEmblem = [
      makeComp({
        id: 'e1',
        name: '纹章一',
        units: [makeUnit({ items: [{ key: 'I1', name: '纹章', imageUrl: '' }] })],
      }),
      makeComp({
        id: 'e2',
        name: '纹章二',
        units: [makeUnit({ items: [{ key: 'I2', name: '金铲铲纹章', imageUrl: '' }] })],
      }),
    ];
    compsMock.mockResolvedValue(makeCompsResponse(onlyEmblem));
    const { container } = renderComps();
    await flush();

    fireEvent.click(screen.getByRole('checkbox', { name: '纹章' }));
    expect(screen.getByText('已隐藏含纹章的阵容')).toBeInTheDocument();
    const box = container.querySelector('.comps-content .state-box') as HTMLElement;
    fireEvent.click(within(box).getByRole('button', { name: '显示纹章阵容' }));
    expect(screen.getByRole('checkbox', { name: '纹章' })).toBeChecked();
    expect(screen.getByRole('button', { name: '纹章一，点击查看详情' })).toBeInTheDocument();
  });
});
