import { TraitChip } from '../../components/data';
import type { SimSynergy } from './synergy';

interface Props {
  synergies: SimSynergy[];
}

export function SimulatorSynergies({ synergies }: Props) {
  return (
    <div className="sim-synergies" aria-label="羁绊">
      <div className="sim-synergies-header">
        <span className="sim-field-label">羁绊</span>
        <span className="muted">{synergies.length ? `${synergies.length} 个` : '放置棋子后自动计算'}</span>
      </div>
      {synergies.length ? (
        <div className="trait-list sim-synergy-list">
          {synergies.map((t) => (
            <TraitChip key={t.key} trait={t} className="sim-synergy-chip" />
          ))}
        </div>
      ) : (
        <div className="sim-synergies-empty muted">棋盘为空时暂无羁绊</div>
      )}
    </div>
  );
}
