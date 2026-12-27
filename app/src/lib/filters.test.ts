import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, filtersKey, pickRegion, pickTier, resolveFilters } from './filters';

describe('filters', () => {
  it('DEFAULT_FILTERS 为冻结的默认筛选（段位默认翡翠+）', () => {
    expect(DEFAULT_FILTERS).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(Object.isFrozen(DEFAULT_FILTERS)).toBe(true);
    expect(DEFAULT_FILTERS.region).toBe('global');
    expect(DEFAULT_FILTERS.tier).toBe('EMERALD+');
    expect(DEFAULT_FILTERS.window).toBe('72');
  });

  it('resolveFilters 补齐默认值、trim、丢弃未知字段', () => {
    expect(resolveFilters()).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(resolveFilters(undefined)).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(resolveFilters(null)).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(resolveFilters({})).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(resolveFilters({ region: '  kr ', tier: ' DIAMOND ', window: ' 24 ' })).toEqual({
      region: 'kr',
      tier: 'DIAMOND',
      window: '24',
    });
    expect(resolveFilters({ region: '   ', tier: '', window: null })).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
    });
    expect(resolveFilters({ region: 'na', extra: 'x' })).toEqual({ region: 'na', tier: 'EMERALD+', window: '72' });
    const withExtra = resolveFilters({ region: 'na', extra: 'x', tier: 'MASTER', window: '48' });
    expect(Object.keys(withExtra).sort()).toEqual(['region', 'tier', 'window']);
    expect(withExtra).not.toHaveProperty('extra');
    // 数字等可字符串化值按 trim 后保留
    expect(resolveFilters({ region: 'kr', tier: 'MASTER', window: 48 })).toEqual({ region: 'kr', tier: 'MASTER', window: '48' });
    // 非对象按空对象处理
    expect(resolveFilters('not-object')).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(resolveFilters(123)).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
  });

  it('resolveFilters 保留历史补丁 version / runId（trim；空值丢弃 = 最新补丁）', () => {
    expect(resolveFilters({ version: ' 19.2 ', runId: ' 20261216T201110Z ' })).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
      version: '19.2',
      runId: '20261216T201110Z',
    });
    expect(resolveFilters({ version: '19.2' })).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
      version: '19.2',
    });
    expect(resolveFilters({ version: '  ', runId: '' })).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
    });
    expect(resolveFilters({ version: 19.2, runId: 20261216 })).toEqual({
      region: 'global',
      tier: 'EMERALD+',
      window: '72',
      version: '19.2',
      runId: '20261216',
    });
  });

  it('resolveFilters 对不在可选集合内的 tier 回退默认 EMERALD+（ALL 合法）', () => {
    for (const tier of ['PLATINUM+', 'PLATINUM', 'GOLD', 'SILVER+', 'BRONZE', 'IRON+', 'UNRANKED', 'UNKNOWN']) {
      expect(resolveFilters({ tier })).toEqual({ region: 'global', tier: 'EMERALD+', window: '72' });
    }
    expect(resolveFilters({ tier: 'ALL' })).toEqual({ region: 'global', tier: 'ALL', window: '72' });
    expect(resolveFilters({ tier: ' emerald ' })).toEqual({ region: 'global', tier: 'emerald', window: '72' });
  });

  it('filtersKey 组合 region|tier|window（先解析默认值）', () => {
    expect(filtersKey()).toBe('global|EMERALD+|72');
    expect(filtersKey({})).toBe('global|EMERALD+|72');
    expect(filtersKey({ region: ' kr ' })).toBe('kr|EMERALD+|72');
    expect(filtersKey({ region: 'na', tier: 'MASTER', window: '24' })).toBe('na|MASTER|24');
    expect(filtersKey({ region: '', tier: '  ', window: null })).toBe('global|EMERALD+|72');
    expect(filtersKey({ tier: 'GOLD' })).toBe('global|EMERALD+|72');
  });

  it('filtersKey 选中历史补丁时追加 |version|runId（最新补丁不追加）', () => {
    expect(filtersKey({ version: '19.2', runId: 'run-1' })).toBe('global|EMERALD+|72|19.2|run-1');
    expect(filtersKey({ version: ' 19.2 ' })).toBe('global|EMERALD+|72|19.2|');
    expect(filtersKey({ runId: ' run-1 ' })).toBe('global|EMERALD+|72||run-1');
    expect(filtersKey({ version: '', runId: '   ' })).toBe('global|EMERALD+|72');
  });

  it('pickRegion / pickTier 只 trim 并回退默认值（tier 校验可选集合）', () => {
    expect(pickRegion()).toBe('global');
    expect(pickRegion('  ')).toBe('global');
    expect(pickRegion(' KR ')).toBe('KR');
    expect(pickRegion(null)).toBe('global');
    expect(pickTier()).toBe('EMERALD+');
    expect(pickTier('')).toBe('EMERALD+');
    expect(pickTier(' master ')).toBe('master');
    expect(pickTier('ALL')).toBe('ALL');
    expect(pickTier('PLATINUM+')).toBe('EMERALD+');
    expect(pickTier('GOLD')).toBe('EMERALD+');
  });
});
