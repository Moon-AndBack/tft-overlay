import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import {
  augments,
  championDetail,
  champions,
  compDetail,
  comps,
  itemDetail,
  itemStats,
  itemsGuide,
  readCache,
} from './opgg';
import type { CacheKind } from './opgg';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const invokeMock = vi.mocked(tauriInvoke);

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue({});
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
});

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('opgg api', () => {
  it('comps 只传非空可选参数（trim 后），含历史补丁 version / runId', async () => {
    await comps();
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_comps', {});
    await comps({ region: ' kr ', tier: '', window: '24' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_comps', { region: 'kr', window: '24' });
    await comps({
      region: 'global',
      tier: 'MASTER',
      window: '48',
      version: ' 19.2 ',
      runId: ' 20261216T201110Z ',
    });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_comps', {
      region: 'global',
      tier: 'MASTER',
      window: '48',
      version: '19.2',
      runId: '20261216T201110Z',
    });
    await comps({ version: '  ', runId: '' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_comps', {});
  });

  it('compDetail 要求 deckId 非空并透传参数', async () => {
    await compDetail(' deck-1 ', { region: 'kr', tier: 'MASTER', window: '72' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_comp_detail', {
      deckId: 'deck-1',
      region: 'kr',
      tier: 'MASTER',
      window: '72',
    });

    invokeMock.mockClear();
    await expect(compDetail('   ')).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'opgg_comp_detail',
      message: '缺少必填参数 deckId',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('champions / championDetail 参数与必填校验', async () => {
    await champions({ region: 'na' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_champions', { region: 'na' });
    await champions();
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_champions', {});

    await championDetail(' DA_Ahri ', { region: 'global', tier: 'DIAMOND' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_champion_detail', {
      championKey: 'DA_Ahri',
      region: 'global',
      tier: 'DIAMOND',
    });

    invokeMock.mockClear();
    await expect(championDetail('')).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'opgg_champion_detail',
      message: '缺少必填参数 championKey',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('无参数命令 augments / itemsGuide 不传 args', async () => {
    await augments();
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_augments');
    await itemsGuide();
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_items_guide');
  });

  it('itemStats 只接受 region / tier 可选参数', async () => {
    await itemStats({ region: 'kr', tier: 'MASTER' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_item_stats', { region: 'kr', tier: 'MASTER' });
    await itemStats({ region: '', tier: '  ' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_item_stats', {});
  });

  it('itemDetail 必填 itemKey 并 trim，只传非空 region / tier', async () => {
    await itemDetail('  DA_Artifact_GoldCollector  ', { region: 'global', tier: 'DIAMOND+' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_item_detail', {
      itemKey: 'DA_Artifact_GoldCollector',
      region: 'global',
      tier: 'DIAMOND+',
    });

    await itemDetail(' T_Item ');
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_item_detail', { itemKey: 'T_Item' });

    await itemDetail('T_Item', { region: '', tier: '  ' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_item_detail', { itemKey: 'T_Item' });

    invokeMock.mockClear();
    await expect(itemDetail('  ')).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'opgg_item_detail',
      message: '缺少必填参数 itemKey',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('readCache 传 kind 与已定义参数（trim），未命中返回 null', async () => {
    invokeMock.mockResolvedValueOnce(null);
    await expect(
      readCache('comps', { region: ' kr ', tier: '', window: '24' }),
    ).resolves.toBeNull();
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_read_cache', {
      kind: 'comps',
      region: 'kr',
      window: '24',
    });

    await readCache('compDetail', { id: ' deck-1 ', region: 'kr', tier: 'MASTER' });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_read_cache', {
      kind: 'compDetail',
      id: 'deck-1',
      region: 'kr',
      tier: 'MASTER',
    });

    await readCache('augments');
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_read_cache', { kind: 'augments' });

    invokeMock.mockClear();
    await expect(readCache('   ' as CacheKind)).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'opgg_read_cache',
      message: '缺少必填参数 kind',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });
});
