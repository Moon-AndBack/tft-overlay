import type { CompareCandidate } from './compareLogic';
import { StateBlock } from '../../components/ui/StateBlock';
import { ComparePicker } from './ComparePicker';
import { CompareTable } from './CompareTable';

export interface FavoritesCompareViewProps {
  loading: boolean;
  error: string | null;
  candidates: readonly CompareCandidate[];
  selection: readonly string[];
  onTogglePick: (id: string) => void;
  onRetry: () => void;
  onGoComps: () => void;
}

/** 阵容对比视图：loading / error → 候选选择器 + 少于 2 个提示 / 并排对比表。 */
export function FavoritesCompareView({
  loading,
  error,
  candidates,
  selection,
  onTogglePick,
  onRetry,
  onGoComps,
}: FavoritesCompareViewProps) {
  if (loading) {
    return (
      <div className="fav-body">
        <StateBlock kind="loading" loadingText="正在读取收藏…" skeletonCount={2} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="fav-body">
        <StateBlock
          kind="error"
          title="读取收藏失败"
          description={error}
          actionLabel="重试"
          onAction={onRetry}
        />
      </div>
    );
  }

  const byId = new Map<string, CompareCandidate>();
  for (const candidate of candidates) {
    if (candidate && candidate.comp && typeof candidate.comp.id === 'string') {
      byId.set(candidate.comp.id, candidate);
    }
  }
  const selected = selection
    .map((id) => byId.get(id))
    .filter((candidate): candidate is CompareCandidate => !!candidate)
    .map((candidate) => candidate.comp);

  return (
    <div className="fav-body">
      <div className="compare-view">
        <ComparePicker
          candidates={candidates}
          selection={selection}
          onToggle={onTogglePick}
          onGoComps={onGoComps}
        />
        {selected.length < 2 ? (
          <div className="state-box compare-hint">
            <div className="state-icon" aria-hidden="true">
              📊
            </div>
            <div className="state-title">
              {selected.length === 0 ? '请选择 2–3 个阵容进行对比' : '已选 1 个，再选 1–2 个阵容即可对比'}
            </div>
            <div className="state-desc">从上方点选阵容，即时对比 Tier、核心数据、羁绊差异与主力英雄。</div>
          </div>
        ) : (
          <CompareTable comps={selected} onRemove={onTogglePick} />
        )}
      </div>
    </div>
  );
}
