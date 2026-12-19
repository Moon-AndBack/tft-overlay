import type { CompareCandidate } from './compareLogic';
import { asText } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { TierBadge } from '../../components/data/TierBadge';

export interface ComparePickerProps {
  candidates: readonly CompareCandidate[];
  selection: readonly string[];
  onToggle: (id: string) => void;
  onGoComps: () => void;
}

/** 对比候选选择器（对齐旧 compareBodyHtml 的 picker 区块）：序号/+、Tier、名称、纯对比篮来源标记。 */
export function ComparePicker({ candidates, selection, onToggle, onGoComps }: ComparePickerProps) {
  if (!candidates.length) {
    return (
      <div className="card compare-picker">
        <div className="state-box state-empty state-inline">
          <div className="state-icon" aria-hidden="true">
            ☆
          </div>
          <div className="state-title">还没有可对比的阵容</div>
          <div className="state-desc">从收藏中选择，或在阵容页把喜欢的阵容加入对比篮。</div>
          <Button variant="primary" size="sm" onClick={onGoComps}>
            去阵容页
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="card compare-picker">
      <div className="compare-picker-head">
        <span className="section-title">选择要对比的阵容</span>
        <span className="muted">已选 {selection.length} / 3</span>
      </div>
      <div className="compare-candidates">
        {candidates.map((candidate) => {
          const comp = candidate.comp;
          const id = asText(comp.id);
          const idx = selection.indexOf(id);
          const active = idx >= 0;
          return (
            <button
              key={id}
              type="button"
              className={`compare-pick${active ? ' is-selected' : ''}`}
              data-comp-id={id}
              aria-pressed={active}
              title={asText(comp.name)}
              onClick={() => onToggle(id)}
            >
              <span className="pick-order">{active ? String(idx + 1) : '+'}</span>
              <TierBadge tier={comp.tier} size="sm" />
              <span className="pick-name">{asText(comp.name) || '未命名阵容'}</span>
              {candidate.favorite ? null : <span className="pick-src">对比篮</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
