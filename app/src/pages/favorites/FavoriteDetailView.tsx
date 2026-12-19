import type { Comp, Positioning, Trait } from '../../types';
import { Button } from '../../components/ui/Button';
import { SectionTitle } from '../../components/ui/SectionTitle';
import { CompDetailHero } from '../../components/data/CompDetailHero';
import { CompDetailUnits } from '../../components/data/CompDetailUnits';
import { PositioningSection } from '../../components/data/PositioningSection';
import { TraitChip } from '../../components/data/TraitChip';

export interface FavoriteDetailViewProps {
  comp: Comp;
  positioning: Positioning | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  isFavorite: boolean;
  favoritePending: boolean;
  onToggleFavorite: (comp: Comp) => void;
  inCompare: boolean;
  compareFull: boolean;
  onToggleCompare: (comp: Comp) => void;
}

/**
 * 收藏详情（对齐旧 renderDetail → comps.renderCompDetail）：
 * 顶栏（返回收藏 + 收藏/对比操作）+ CompDetailHero + 羁绊 + CompDetailUnits + PositioningSection。
 * comp 优先为详情响应 comp，其次当前收藏快照。
 */
export function FavoriteDetailView({
  comp,
  positioning,
  loading,
  error,
  onRetry,
  onBack,
  isFavorite,
  favoritePending,
  onToggleFavorite,
  inCompare,
  compareFull,
  onToggleCompare,
}: FavoriteDetailViewProps) {
  const traits: Trait[] = Array.isArray(comp.traits) ? comp.traits : [];
  const compareTitle = inCompare
    ? '点击移出对比篮'
    : compareFull
      ? '对比篮已满（最多 3 个阵容）'
      : '加入对比篮（最多 3 个）';

  return (
    <div className="comp-detail-host">
      <div className="comp-detail" data-comp-id={comp.id}>
        <div className="detail-topbar">
          <Button variant="ghost" size="sm" className="detail-back" onClick={onBack}>
            ← 返回收藏
          </Button>
          <div className="detail-actions">
            <Button
              size="sm"
              active={isFavorite}
              className="detail-btn fav-btn"
              aria-pressed={isFavorite}
              title={isFavorite ? '点击取消收藏' : '收藏该阵容'}
              disabled={favoritePending}
              onClick={() => onToggleFavorite(comp)}
            >
              {favoritePending ? '处理中…' : isFavorite ? '★ 已收藏' : '☆ 收藏'}
            </Button>
            <Button
              size="sm"
              active={inCompare}
              className="detail-btn cmp-btn"
              aria-pressed={inCompare}
              title={compareTitle}
              onClick={() => onToggleCompare(comp)}
            >
              {inCompare ? '✓ 已在对比篮' : '+ 加入对比篮'}
            </Button>
          </div>
        </div>
        <CompDetailHero comp={comp} />
        <section className="detail-section card-soft">
          <SectionTitle title="羁绊" meta={`${traits.length} 个`} />
          {traits.length ? (
            <div className="trait-list">
              {traits.map((trait, index) => (
                <TraitChip
                  key={`${trait && trait.key ? trait.key : 'trait'}-${index}`}
                  trait={trait}
                  className="trait-chip-lg"
                />
              ))}
            </div>
          ) : (
            <div className="muted">暂无羁绊数据</div>
          )}
        </section>
        <CompDetailUnits comp={comp} />
        <PositioningSection
          comp={comp}
          positioning={positioning}
          loading={loading}
          error={error}
          onRetry={error ? onRetry : undefined}
        />
      </div>
    </div>
  );
}
