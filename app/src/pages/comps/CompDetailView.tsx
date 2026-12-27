/**
 * 阵容详情视图：PageScroll > .comp-detail-host > .comp-detail
 * 结构对齐旧 compDetailHtml：topbar（返回 / 收藏 / 对比）+ CompDetailHero + 羁绊 + 主力/灵活位 + 站位参考。
 */
import type { ReactNode, Ref } from 'react';
import type { Comp, CompDetailResponse, Trait } from '../../types';
import { asArray, asText } from '../../lib/format';
import { PageScroll } from '../../shell/PageScroll';
import { Button, SectionTitle } from '../../components/ui';
import { CompDetailHero, CompDetailUnits, PositioningSection, TraitChip } from '../../components/data';
import {
  ArtifactsSection,
  AugmentsSection,
  CoreComponentsSection,
  EmblemsSection,
  ItemPrioritySection,
  SituationalSection,
  TimelineSection,
  VariantsSection,
} from './detailSections';

export interface CompDetailViewProps {
  scrollRef: Ref<HTMLDivElement>;
  comp: Comp | null;
  response: CompDetailResponse | null;
  loading: boolean;
  error: string | null;
  isFavorite: boolean;
  favoriteBusy: boolean;
  inCompare: boolean;
  compareFull: boolean;
  onBack: () => void;
  onToggleFavorite: (comp: Comp) => void;
  onToggleCompare: (comp: Comp) => void;
  onRetryDetail: () => void;
  onSimulate?: () => void;
}

export function CompDetailView({
  scrollRef,
  comp,
  response,
  loading,
  error,
  isFavorite,
  favoriteBusy,
  inCompare,
  compareFull,
  onBack,
  onToggleFavorite,
  onToggleCompare,
  onRetryDetail,
  onSimulate,
}: CompDetailViewProps) {
  const currentComp = comp ?? response?.comp ?? null;
  const positioning = loading ? null : (response?.positioning ?? null);
  const errorText = error || null;

  let content: ReactNode = null;
  if (currentComp) {
    const id = asText(currentComp.id);
    const traits = asArray<Trait>(currentComp.traits);
    const favoriteLabel = favoriteBusy ? '处理中…' : isFavorite ? '★ 已收藏' : '☆ 收藏';
    const compareLabel = inCompare ? '✓ 已在对比篮' : '+ 加入对比篮';
    const compareTip = inCompare
      ? '点击移出对比篮'
      : compareFull
        ? '对比篮已满（最多 3 个阵容）'
        : '加入对比篮（最多 3 个）';

    content = (
      <div className="comp-detail" data-comp-id={id}>
        <div className="detail-topbar">
          <Button
            size="sm"
            className="detail-back"
            data-detail-action="back"
            title="返回阵容列表"
            onClick={onBack}
          >
            返回阵容列表
          </Button>
          <div className="detail-actions">
            <Button
              size="sm"
              className={`detail-btn fav-btn${isFavorite ? ' is-active' : ''}`}
              active={isFavorite}
              aria-pressed={isFavorite}
              title={isFavorite ? '点击取消收藏' : '收藏该阵容'}
              disabled={favoriteBusy}
              data-detail-action="favorite"
              onClick={() => onToggleFavorite(currentComp)}
            >
              {favoriteLabel}
            </Button>
            <Button
              size="sm"
              className={`detail-btn cmp-btn${inCompare ? ' is-active' : ''}`}
              active={inCompare}
              aria-pressed={inCompare}
              title={compareTip}
              data-detail-action="compare"
              onClick={() => onToggleCompare(currentComp)}
            >
              {compareLabel}
            </Button>
            {onSimulate ? (
              <Button
                type="button"
                size="sm"
                className="detail-btn sim-btn"
                title="将当前阵容带入模拟页"
                aria-label="带入模拟"
                data-detail-action="simulate"
                onClick={onSimulate}
              >
                带入模拟
              </Button>
            ) : null}
          </div>
        </div>
        <CompDetailHero comp={currentComp} />
        <section className="detail-section card-soft">
          <SectionTitle title="羁绊" meta={`${traits.length} 个`} />
          {traits.length ? (
            <div className="trait-list">
              {traits.map((trait, index) => (
                <TraitChip
                  key={trait?.key || `trait-${index}`}
                  trait={trait}
                  className="trait-chip-lg"
                />
              ))}
            </div>
          ) : (
            <div className="muted">暂无羁绊数据</div>
          )}
        </section>
        <CompDetailUnits comp={currentComp} />
        <PositioningSection
          comp={currentComp}
          positioning={positioning}
          loading={loading}
          error={errorText}
          onRetry={errorText ? onRetryDetail : undefined}
        />
        <VariantsSection variants={response?.variants} />
        <SituationalSection units={response?.situationalUnits} />
        <EmblemsSection emblems={response?.emblems} />
        <CoreComponentsSection components={response?.coreComponents} />
        <ArtifactsSection artifacts={response?.artifacts} />
        <TimelineSection timeline={response?.timeline} />
        <ItemPrioritySection itemPriority={response?.itemPriority} />
        <AugmentsSection recommendedAugments={response?.recommendedAugments} />
      </div>
    );
  }

  return (
    <PageScroll ref={scrollRef}>
      <div className="comp-detail-host">{content}</div>
    </PageScroll>
  );
}
