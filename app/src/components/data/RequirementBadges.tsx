import type { RequirementBadge } from '../../types';
import { asText } from '../../lib/format';
import { SafeImg } from '../ui/SafeImg';

export interface RequirementBadgesProps {
  /** 需求徽章列表；旧收藏快照缺失/非数组按空处理（不渲染占位） */
  badges: readonly RequirementBadge[] | null | undefined;
  className?: string;
}

/** 需求徽章组（v1.2）：augment 显示「英雄强化 · 名称」，emblem 显示「必备：名称」；悬停 title 为 description（空则名称）。 */
export function RequirementBadges({ badges, className }: RequirementBadgesProps) {
  const list = Array.isArray(badges)
    ? badges.filter((badge): badge is RequirementBadge => !!badge && typeof badge === 'object')
    : [];
  if (!list.length) return null;

  return (
    <div className={['req-badges', className].filter(Boolean).join(' ')}>
      {list.map((badge, index) => {
        const type = asText(badge.type).trim();
        const name = asText(badge.name).trim();
        const description = asText(badge.description).trim();
        const isAugment = type === 'augment';
        const isEmblem = type === 'emblem';
        const kindCls = isAugment ? 'is-augment' : isEmblem ? 'is-emblem' : 'is-other';
        const glyph = isAugment ? '强' : isEmblem ? '纹' : '需';
        const text = isAugment
          ? name
            ? `英雄强化 · ${name}`
            : '英雄强化'
          : isEmblem
            ? name
              ? `必备：${name}`
              : '必备'
            : name || description || type || '需求';
        const title = description || name || text;
        const key = asText(badge.key).trim();

        return (
          <span
            key={key ? `${key}-${index}` : `req-badge-${index}`}
            className={`req-badge ${kindCls}`}
            title={title}
          >
            <SafeImg src={asText(badge.imageUrl)} alt="" className="req-badge-icon" glyph={glyph} />
            <span className="req-badge-text">{text}</span>
          </span>
        );
      })}
    </div>
  );
}
