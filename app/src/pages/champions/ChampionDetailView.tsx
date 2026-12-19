import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Champion, CompFilters } from '../../types';
import { asText } from '../../lib/format';
import { regionLabel, tierLabel } from '../../lib/labels';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { useShell } from '../../state/shell/ShellProvider';
import { useToast } from '../../state/toast/ToastProvider';
import { PageScroll } from '../../shell/PageScroll';
import { Button, SelectField, StateBlock } from '../../components/ui';
import { ChampionHero, DetailTabSection } from '../../components/data';
import { useChampionDetailData } from './useChampionsData';
import { CHAMPION_TIER_OPTIONS } from './championTier';
import { ChampionAbilitySection, ChampionBaseStatsSection } from './ChampionInfoSections';
import { ChampionBuildRank } from './ChampionBuildRank';
import { ChampionFitSection } from './ChampionFitSection';

export interface ChampionDetailViewProps {
  championKey: string;
  fallbackChampion: Champion | null;
  filters: CompFilters;
  /** 本页段位筛选（默认 ALL）；切换后重新请求对应 tier 的详情 */
  tier: string;
  onTierChange: (tier: string) => void;
  onBack: () => void;
}

/**
 * 英雄详情视图：.champs-toolbar（返回 + 段位筛选）+ PageScroll > #champ-detail-body。
 * 每次进入重新挂载：顶级 tab 默认「出装排行」、出装列表子 tab/筛选重置、适配阵容展开态清空、滚动从顶部开始。
 */
export function ChampionDetailView({
  championKey,
  fallbackChampion,
  filters,
  tier,
  onTierChange,
  onBack,
}: ChampionDetailViewProps) {
  const model = useChampionDetailData(championKey, filters, tier, fallbackChampion);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [expandedFitId, setExpandedFitId] = useState<string | null>(null);
  const { navigate } = useShell();
  const toast = useToast();

  const handleToggleFit = useCallback((compId: string) => {
    const id = asText(compId);
    if (!id) return;
    setExpandedFitId((prev) => (prev === id ? null : id));
  }, []);

  usePageStatus({
    loading: model.loading,
    error: model.error,
    cache: model.loading || model.error ? null : model.cache,
    meta: model.loading || model.error ? null : model.meta,
  });
  useRegisterRefresh(model.refreshAll);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, []);

  const handleRetryDetail = () => {
    void model.refreshDetail().catch(() => undefined);
  };
  const handleRetryFit = () => {
    void model.refreshFit().catch(() => undefined);
  };
  const handleGoComps = useCallback(
    (compName: string) => {
      navigate('comps');
      if (compName) {
        toast(`已打开阵容页，可在搜索框输入「${compName}」查看该阵容`, 'info', 3200);
      }
    },
    [navigate, toast],
  );

  return (
    <div className="page champions-page detail-page">
      <div className="champs-toolbar champ-detail-toolbar">
        <div className="detail-topbar">
          <Button variant="ghost" size="sm" className="detail-back" onClick={onBack}>
            ← 返回英雄列表
          </Button>
          <div className="champ-detail-controls">
            <SelectField
              ariaLabel="段位"
              value={tier}
              options={CHAMPION_TIER_OPTIONS}
              onChange={onTierChange}
              className="champ-detail-tier"
            />
            <span className="muted champ-detail-ctx">
              段位 {tierLabel(tier)} · 区域 {regionLabel(filters.region)}
            </span>
          </div>
        </div>
      </div>
      <PageScroll ref={scrollRef}>
        <div id="champ-detail-body" className="champ-detail-body">
          {model.loading ? (
            <StateBlock kind="loading" loadingText="正在加载英雄详情…" skeletonCount={2} />
          ) : model.error ? (
            <StateBlock
              kind="error"
              title="加载英雄详情失败"
              description={model.error}
              actionLabel="重试"
              onAction={handleRetryDetail}
            />
          ) : !model.detailData ? (
            <StateBlock kind="empty" title="暂无英雄详情" description="请返回列表重新选择英雄。" />
          ) : (
            <div className="champ-detail">
              <ChampionHero
                champion={model.champion}
                stats={model.stats}
                tier={tier}
                region={filters.region}
              />
              <ChampionAbilitySection champion={model.champion} />
              <ChampionBaseStatsSection champion={model.champion} detailData={model.detailData} />
              <DetailTabSection
                ariaLabel="出装排行与适配阵容"
                items={[
                  {
                    key: 'builds',
                    label: '出装排行',
                    content: <ChampionBuildRank detailData={model.detailData} />,
                  },
                  {
                    key: 'fit',
                    label: '适配阵容',
                    content: (
                      <ChampionFitSection
                        championKey={championKey}
                        loading={model.fitLoading}
                        error={model.fitError}
                        comps={model.fitComps}
                        expandedFitId={expandedFitId}
                        onToggleFit={handleToggleFit}
                        onRetryFit={handleRetryFit}
                        onGoComps={handleGoComps}
                      />
                    ),
                  },
                ]}
              />
            </div>
          )}
        </div>
      </PageScroll>
    </div>
  );
}
