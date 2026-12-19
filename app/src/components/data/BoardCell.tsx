import type { BoardCellModel } from '../../lib/board';
import { appendChampionAbility } from '../../lib/tooltip';
import { SafeImg } from '../ui/SafeImg';

export interface BoardCellProps {
  cell: BoardCellModel;
}

/** 棋盘单格：空格占位 .board-cell.is-empty；占用格 .board-cell.is-occupied(.cost-N)(.is-unlock) + .board-unit。 */
export function BoardCell({ cell }: BoardCellProps) {
  const unit = cell.unit;
  if (!unit) {
    return <div className="board-cell is-empty" aria-hidden="true" />;
  }
  const unlock: string[] = Array.isArray(unit.unlock) ? unit.unlock : [];
  const hasUnlock = unlock.length > 0;
  const classes = ['board-cell', 'is-occupied', unit.costClass, hasUnlock ? 'is-unlock' : ''].filter(Boolean).join(' ');
  // 棋盘格悬停提示追加英雄技能（清洗后的描述）；无缓存/无 ability 时保持 buildBoardModel 原 title
  const tip = appendChampionAbility(unit.title, unit.key);

  return (
    <div className={classes} title={tip}>
      <div className={['board-unit', unit.isCore ? 'is-core' : ''].filter(Boolean).join(' ')}>
        <SafeImg src={unit.imageUrl} alt={unit.name} className="board-unit-img" />
        {unit.star >= 2 ? (
          <span className="board-unit-star" aria-label={`${unit.star} 星`}>
            {'★'.repeat(unit.star)}
          </span>
        ) : null}
        {hasUnlock ? (
          <span className="unlock-badge" aria-hidden="true">
            解
          </span>
        ) : null}
        <span className="board-unit-name">{unit.name}</span>
      </div>
    </div>
  );
}
