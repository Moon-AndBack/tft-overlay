import { asNumber, asText } from '../../lib/format';
import { costClassFor } from '../../lib/cost';
import { unlockOf } from '../../lib/unlock';
import { dataCache } from '../../lib/dataCache';
import { appendChampionAbility } from '../../lib/tooltip';
import { SafeImg } from '../ui/SafeImg';

/** 头像展示所需的最小单位字段（Unit / Champion 均可结构赋值）。 */
export interface UnitLike {
  key?: string;
  name?: string;
  imageUrl?: string;
  cost?: number;
  star?: number;
  isCore?: boolean;
  unlock?: string[];
}

export interface UnitAvatarProps {
  unit: UnitLike;
  size?: 'sm' | 'md' | 'lg';
  showStar?: boolean;
  showCore?: boolean;
  /** 对比篮 / 收藏共同主力：追加 .is-shared 蓝框 */
  shared?: boolean;
  className?: string;
}

/**
 * 棋子头像（旧 components.unitAvatar 对齐）：
 * 费用色环（缺 cost 时经 dataCache.lookupChampion 回退）+ 星级角标 + 核心“核”标 + 解锁“解”标。
 */
export function UnitAvatar({ unit, size = 'md', showStar = true, showCore = true, shared = false, className }: UnitAvatarProps) {
  const u: UnitLike = unit && typeof unit === 'object' ? unit : {};
  const name = asText(u.name) || '未知';
  const core = !!u.isCore;
  let star = Math.floor(asNumber(u.star, 1));
  if (!Number.isFinite(star) || star < 1) star = 1;
  if (star > 3) star = 3;

  const costCls = costClassFor(u, dataCache.lookupChampion);
  const unlock = unlockOf(u, undefined, dataCache.lookupChampion);
  const unlockJoins = unlock.join('；');
  const baseTip = name + (core ? ' · 核心' : '') + ' · ' + star + '星' + (unlock.length ? ' · 解锁：' + unlockJoins : '');
  // 悬停阵容棋子额外显示英雄技能（名称 + 清洗后的描述）；无缓存/无 ability 时退化为原提示
  const tip = appendChampionAbility(baseTip, u.key);
  const classes = [
    'unit-avatar',
    `unit-avatar-${size}`,
    costCls,
    core ? 'is-core' : '',
    shared ? 'is-shared' : '',
    unlock.length ? 'is-unlock' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} title={tip}>
      <SafeImg src={u.imageUrl} alt={name} className="unit-avatar-img" />
      {showStar ? (
        <span className="unit-star" aria-hidden="true">
          {'★'.repeat(star)}
        </span>
      ) : null}
      {showCore && core ? (
        <span className="unit-core-dot" title="核心棋子">
          核
        </span>
      ) : null}
      {unlock.length ? (
        <span className="unlock-badge" aria-hidden="true">
          解
        </span>
      ) : null}
    </span>
  );
}
