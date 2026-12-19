import { tierClass, tierKey } from '../../lib/tier';

export interface TierBadgeProps {
  tier: unknown;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/** Tier 徽章：.tier-badge + .tier-{s..d|none} + 可选 .tier-badge-{sm|md|lg}。 */
export function TierBadge({ tier, size, className }: TierBadgeProps) {
  const key = tierKey(tier);
  const classes = ['tier-badge', size ? `tier-badge-${size}` : '', tierClass(tier), className]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={classes} title={`Tier ${key || '未知'}`}>
      {key || '—'}
    </span>
  );
}
