/**
 * 英雄页数据编排：把 opgg 查询 hooks 的原始响应整理为页面可直接消费的模型
 * （列表：champions/meta/cache；详情：detail + fit comps + 刷新函数）。
 */
import { useCallback, useMemo } from 'react';
import type { CacheInfo, Champion, ChampionStats, CompFilters, StatusMeta } from '../../types';
import { useChampionDetailQuery, useChampionsQuery, useFitCompsQuery } from '../../state/query/opggQueries';
import { dataCache } from '../../lib/dataCache';
import { asArray, asText } from '../../lib/format';
import { asChampionLike, isRecord, isStatsShape, toCacheInfo, toStatusMeta } from './championLogic';
import { CHAMPION_DETAIL_DEFAULT_TIER } from './championTier';

export interface ChampionsListModel {
  loading: boolean;
  error: string | null;
  /** 是否已拿到响应对象（用于概览条显隐） */
  hasData: boolean;
  champions: Champion[];
  meta: StatusMeta | null;
  cache: CacheInfo | null;
  refresh: () => Promise<void>;
}

/** 英雄列表查询模型（挂载视图内调用；缓存命中时首帧即有数据且不请求）。 */
export function useChampionsListData(region: string): ChampionsListModel {
  const query = useChampionsQuery(region);
  const raw: unknown = query.data;
  const record = isRecord(raw) ? raw : null;
  const champions = asArray<Champion>(record ? record.champions : null);
  const meta = record ? toStatusMeta(record.meta) : null;
  const cache = record ? toCacheInfo(record.cache) : null;
  const queryRefresh = query.refresh;
  const refresh = useCallback((): Promise<void> => queryRefresh(), [queryRefresh]);
  return {
    loading: query.loading,
    error: query.error,
    hasData: record !== null,
    champions,
    meta,
    cache,
    refresh,
  };
}

export interface ChampionDetailModel {
  loading: boolean;
  error: string | null;
  cache: CacheInfo | null;
  meta: StatusMeta | null;
  /** 详情原始响应（Record 形态，供基础属性探测/出装排行等未知字段容错读取）。 */
  detailData: Record<string, unknown> | null;
  /** 头卡与技能用的英雄对象（详情 champion 缺失时回退列表传入的英雄）。 */
  champion: Champion;
  /** 传入 ChampionHero 的统计（优先 detail.stats，其次 champion.stats）。 */
  stats: ChampionStats | undefined;
  refreshDetail: () => Promise<void>;
  refreshFit: () => Promise<void>;
  /** 页面级刷新：详情强制刷新；适配阵容失败静默（与旧 loadFitComps 一致）。 */
  refreshAll: () => Promise<void>;
  fitLoading: boolean;
  fitError: string | null;
  /** 适配阵容列表（comps 数组）；未拿到响应时为 null。 */
  fitComps: unknown[] | null;
}

/**
 * 英雄详情 + 适配阵容查询模型。
 * 详情查询使用本页段位（默认 ALL），region 取全局 filters 快照；适配阵容仍用 filters 快照（comps 口径不变）。
 */
export function useChampionDetailData(
  championKey: string,
  filters: CompFilters,
  tier: string,
  fallbackChampion: Champion | null,
): ChampionDetailModel {
  const detailTier = asText(tier).trim() || CHAMPION_DETAIL_DEFAULT_TIER;
  const detailQuery = useChampionDetailQuery(championKey, filters.region, detailTier);
  const fitQuery = useFitCompsQuery(championKey, filters);

  const rawDetail: unknown = detailQuery.data;
  const detailRecord = isRecord(rawDetail) ? rawDetail : null;
  const rawChampion: unknown =
    detailRecord && isRecord(detailRecord.champion) ? detailRecord.champion : fallbackChampion;
  const champion = asChampionLike(rawChampion);
  const stats: ChampionStats | undefined =
    detailRecord && isStatsShape(detailRecord.stats)
      ? detailRecord.stats
      : isStatsShape(champion.stats)
        ? champion.stats
        : undefined;

  const fallbackMeta = useMemo<StatusMeta | null>(() => {
    const cached = dataCache.getChampions(filters.region);
    const rawResp: unknown = cached ? cached.response : null;
    const respRecord = isRecord(rawResp) ? rawResp : null;
    return respRecord ? toStatusMeta(respRecord.meta) : null;
  }, [filters.region]);

  const meta = (detailRecord ? toStatusMeta(detailRecord.meta) : null) ?? fallbackMeta;
  const cache = detailRecord ? toCacheInfo(detailRecord.cache) : null;

  const rawFit: unknown = fitQuery.data;
  const fitRecord = isRecord(rawFit) ? rawFit : null;
  const fitComps = fitRecord ? asArray<unknown>(fitRecord.comps) : null;
  const fitLoading = fitQuery.loading || (fitQuery.data === null && !fitQuery.error);

  const detailRefresh = detailQuery.refresh;
  const fitRefresh = fitQuery.refresh;
  const refreshDetail = useCallback((): Promise<void> => detailRefresh(), [detailRefresh]);
  const refreshFit = useCallback((): Promise<void> => fitRefresh(), [fitRefresh]);
  const refreshAll = useCallback((): Promise<void> => {
    const detailPromise = detailRefresh();
    const fitPromise = fitRefresh().catch((): void => undefined);
    return Promise.all([detailPromise, fitPromise]).then((): void => undefined);
  }, [detailRefresh, fitRefresh]);

  return {
    loading: detailQuery.loading,
    error: detailQuery.error,
    cache,
    meta,
    detailData: detailRecord,
    champion,
    stats,
    refreshDetail,
    refreshFit,
    refreshAll,
    fitLoading,
    fitError: fitQuery.error,
    fitComps,
  };
}
