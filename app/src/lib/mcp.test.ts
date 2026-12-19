import { describe, expect, it } from 'vitest';
import { formatDateTime } from './format';
import { ITEM_DETAIL_SOURCE_PREFIX, itemDetailCacheHint, itemDetailSourceText, resolveMcpChampion } from './mcp';

const ISO = '2026-12-17T08:00:00';
const AT = formatDateTime(ISO);

describe('itemDetailSourceText', () => {
  it('来源文案包含 op.gg 装备详情与 meta-trends/item/{itemKey}，不含旧数据源字样', () => {
    expect(ITEM_DETAIL_SOURCE_PREFIX).toBe('数据来源：op.gg 装备详情');
    expect(itemDetailSourceText('DA_Artifact_GoldCollector')).toBe(
      '数据来源：op.gg 装备详情 · meta-trends/item/DA_Artifact_GoldCollector',
    );
    expect(itemDetailSourceText('  C_Sword  ')).toBe(
      '数据来源：op.gg 装备详情 · meta-trends/item/C_Sword',
    );
    expect(itemDetailSourceText('')).toBe('数据来源：op.gg 装备详情');
    expect(itemDetailSourceText('   ')).toBe('数据来源：op.gg 装备详情');
    expect(itemDetailSourceText(null)).toBe('数据来源：op.gg 装备详情');
  });
});

describe('itemDetailCacheHint', () => {
  it('离线缓存回退：fromCache=true 优先 cachedAt，缺失则省略', () => {
    expect(itemDetailCacheHint({ fromCache: true, cachedAt: ISO }, { fetchedAt: ISO })).toEqual({
      fromCache: true,
      text: `离线缓存 · 缓存于 ${AT}`,
    });
    expect(itemDetailCacheHint({ fromCache: true, cachedAt: null }, null)).toEqual({ fromCache: true, text: '离线缓存' });
    expect(itemDetailCacheHint({ fromCache: true, cachedAt: '' }, { fetchedAt: ISO })).toEqual({
      fromCache: true,
      text: '离线缓存',
    });
    expect(itemDetailCacheHint({ fromCache: true }, undefined)).toEqual({ fromCache: true, text: '离线缓存' });
    expect(itemDetailCacheHint({ fromCache: true, cachedAt: 'bad' }, null)).toEqual({
      fromCache: true,
      text: '离线缓存 · 缓存于 —',
    });
  });

  it('实时：优先 cache.cachedAt，其次 meta.fetchedAt，都无则空串', () => {
    const fetched = '2026-12-18T09:30:00';
    expect(itemDetailCacheHint({ fromCache: false, cachedAt: ISO }, { fetchedAt: fetched })).toEqual({
      fromCache: false,
      text: `更新于 ${AT}`,
    });
    expect(itemDetailCacheHint({ fromCache: false, cachedAt: null }, { fetchedAt: fetched })).toEqual({
      fromCache: false,
      text: `更新于 ${formatDateTime(fetched)}`,
    });
    expect(itemDetailCacheHint({}, { version: '19.1c', region: 'global', tier: 'ALL', season: 19 })).toEqual({
      fromCache: false,
      text: '',
    });
    expect(itemDetailCacheHint({ fromCache: false, cachedAt: ISO }, { version: '19.1c', region: 'global', tier: 'ALL', season: 19 })).toEqual({
      fromCache: false,
      text: `更新于 ${AT}`,
    });
    expect(itemDetailCacheHint(null, null)).toEqual({ fromCache: false, text: '' });
    expect(itemDetailCacheHint(undefined, undefined)).toEqual({ fromCache: false, text: '' });
    expect(itemDetailCacheHint({ fromCache: false, cachedAt: null }, { fetchedAt: '' })).toEqual({
      fromCache: false,
      text: '',
    });
    expect(itemDetailCacheHint({ fromCache: false, cachedAt: 'bad' }, null)).toEqual({
      fromCache: false,
      text: '更新于 —',
    });
  });
});

describe('resolveMcpChampion', () => {
  it('解析命中英雄的 name / imageUrl / cost / unlock', () => {
    const seen: string[] = [];
    const lookup = (key: string) => {
      seen.push(key);
      if (key === 'DA_Jhin19') {
        return { name: '烬', imageUrl: 'https://img/jhin.png', cost: 5, unlock: ['解锁条件：5'], key: 'DA_Jhin19' };
      }
      if (key === 'DA_Seven') return { name: '七费', imageUrl: '', cost: 7 };
      if (key === 'DA_NoName') return { name: '', cost: 0 };
      return null;
    };
    const hit = resolveMcpChampion({ characterId: 'DA_Jhin19', totalCount: 100 }, lookup);
    expect(hit).toEqual({
      id: 'DA_Jhin19',
      name: '烬',
      imageUrl: 'https://img/jhin.png',
      cost: 5,
      costClass: 'cost-5',
      unlock: ['解锁条件：5'],
      unlockText: '解锁条件：5',
      matched: true,
    });
    expect(seen).toContain('DA_Jhin19');

    const seven = resolveMcpChampion({ characterId: 'DA_Seven' }, lookup);
    expect(seven.cost).toBe(7);
    expect(seven.costClass).toBe('cost-7');
    expect(seven.name).toBe('七费');
    expect(seven.unlock).toEqual([]);
    expect(seven.matched).toBe(true);

    const noName = resolveMcpChampion({ characterId: 'DA_NoName' }, lookup);
    expect(noName.name).toBe('DA_NoName');
    expect(noName.costClass).toBe('');
    expect(noName.matched).toBe(true);
  });

  it('trim characterId；支持字符串入参；缺失时回退 characterId + 占位', () => {
    const lookup = (key: string) =>
      key === 'DA_Jhin19' ? { name: '烬', imageUrl: 'https://img/jhin.png', cost: 4, unlock: [] } : null;
    const trimmed = resolveMcpChampion({ characterId: '  DA_Jhin19  ' }, lookup);
    expect(trimmed.id).toBe('DA_Jhin19');
    expect(trimmed.name).toBe('烬');
    expect(trimmed.costClass).toBe('cost-4');

    const byString = resolveMcpChampion(' DA_Jhin19 ', lookup);
    expect(byString.id).toBe('DA_Jhin19');
    expect(byString.name).toBe('烬');
    expect(byString.matched).toBe(true);

    const missing = resolveMcpChampion({ characterId: 'UNKNOWN' }, lookup);
    expect(missing).toEqual({
      id: 'UNKNOWN',
      name: 'UNKNOWN',
      imageUrl: '',
      cost: 0,
      costClass: '',
      unlock: [],
      unlockText: '',
      matched: false,
    });

    const empty = resolveMcpChampion({}, lookup);
    expect(empty).toEqual({
      id: '',
      name: '未知英雄',
      imageUrl: '',
      cost: 0,
      costClass: '',
      unlock: [],
      unlockText: '',
      matched: false,
    });
    expect(resolveMcpChampion('   ', lookup).name).toBe('未知英雄');
    expect(resolveMcpChampion(null, lookup).name).toBe('未知英雄');
  });

  it('无 lookup / lookup 抛错 / 返回空时安全降级', () => {
    const noLookup = resolveMcpChampion({ characterId: 'DA_Jhin19' });
    expect(noLookup.name).toBe('DA_Jhin19');
    expect(noLookup.matched).toBe(false);
    expect(noLookup.unlock).toEqual([]);

    const throwing = resolveMcpChampion({ characterId: 'X' }, () => {
      throw new Error('boom');
    });
    expect(throwing).toMatchObject({
      id: 'X',
      name: 'X',
      imageUrl: '',
      cost: 0,
      costClass: '',
      unlock: [],
      unlockText: '',
      matched: false,
    });

    const nullReturn = resolveMcpChampion({ characterId: 'X' }, () => null);
    expect(nullReturn.matched).toBe(false);
    expect(nullReturn.name).toBe('X');
  });
});
