import { unlockListOf, unlockText } from '../../lib/unlock';

export interface UnlockNoteProps {
  unlock: readonly string[];
  /** inline=.unit-unlock（详情单位）/ compact=.unit-unlock.is-compact（chip）/ champion=.champ-unlock（英雄头卡） */
  variant: 'inline' | 'compact' | 'champion';
  className?: string;
}

/** 解锁条件文案块：多条件以全角分号“；”连接；无有效条件时不渲染。 */
export function UnlockNote({ unlock, variant, className }: UnlockNoteProps) {
  const list = unlockListOf(unlock);
  if (!list.length) return null;
  const text = unlockText(list);
  const tip = `解锁条件：${text}`;

  if (variant === 'champion') {
    return (
      <div className={['champ-unlock', className].filter(Boolean).join(' ')} title={tip}>
        <span className="champ-unlock-badge">解锁</span>
        <span className="champ-unlock-text">{text}</span>
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <span className={['unit-unlock', 'is-compact', className].filter(Boolean).join(' ')} title={tip}>
        解锁：{text}
      </span>
    );
  }

  return (
    <div className={['unit-unlock', className].filter(Boolean).join(' ')} title={tip}>
      解锁：<span className="unit-unlock-text">{text}</span>
    </div>
  );
}
