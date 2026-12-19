import { costTokenSelected } from '../../lib/championSearch';
import { COST_FILTER_OPTIONS } from './championLogic';
import type { CostToken } from './championLogic';

export interface CostFilterChipsProps {
  costs: readonly CostToken[];
  /** 传 'all' 或费用 token 字符串（'1'..'5' / '5+'），由页面逻辑归一化切换 */
  onToggle: (raw: string) => void;
}

/** 费用多选 chips：全部 + 1–5 费（费用色底）+ 五费+（cost > 5 才匹配）。 */
export function CostFilterChips({ costs, onToggle }: CostFilterChipsProps) {
  const allActive = costs.length === 0;
  return (
    <div className="champ-cost-filter" role="group" aria-label="费用筛选">
      <button
        type="button"
        className={`cost-chip${allActive ? ' is-active' : ''}`}
        data-action="toggle-cost"
        data-cost="all"
        aria-pressed={allActive}
        onClick={() => onToggle('all')}
      >
        全部
      </button>
      {COST_FILTER_OPTIONS.map((opt) => {
        const active = costTokenSelected(costs, opt.value);
        const raw = String(opt.value);
        return (
          <button
            key={opt.cls}
            type="button"
            className={`cost-chip ${opt.cls}${active ? ' is-active' : ''}`}
            data-action="toggle-cost"
            data-cost={raw}
            aria-pressed={active}
            onClick={() => onToggle(raw)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
