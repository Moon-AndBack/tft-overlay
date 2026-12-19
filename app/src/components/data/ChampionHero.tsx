import type { Champion, ChampionStats, TraitRef } from '../../types';
import { asNumber, asText, fixed, int, pct, roleText } from '../../lib/format';
import { regionLabel, tierLabel } from '../../lib/labels';
import { costClassFor } from '../../lib/cost';
import { unlockOf } from '../../lib/unlock';
import { dataCache } from '../../lib/dataCache';
import { SafeImg } from '../ui/SafeImg';
import { Tag } from '../ui/Tag';
import { TraitChip } from './TraitChip';
import { StatsGrid, type StatTile } from './StatsGrid';
import { UnlockNote } from './UnlockNote';

export interface ChampionHeroProps {
  champion: Champion;
  /** 缺省取 champion.stats */
  stats?: ChampionStats | null;
  tier?: string | null;
  region?: string | null;
  /** page=英雄页详情头卡；rec=合成推荐页复用（追加 rec-champ-hero） */
  variant?: 'page' | 'rec';
}

/** 英雄头卡：费用色头像 + 解锁角标/文案、名称、费用/职业/段位标签、羁绊、综合统计。 */
export function ChampionHero({ champion, stats, tier, region, variant = 'page' }: ChampionHeroProps) {
  const champ: Partial<Champion> = champion && typeof champion === 'object' ? champion : {};
  const name = asText(champ.name) || '未知英雄';
  const costNum = Math.round(asNumber(champ.cost, 0));
  const costText = costNum > 0 ? `${costNum} 费` : '费用未知';
  const costCls = costClassFor(champ, dataCache.lookupChampion);
  const role = roleText(champ.role);
  const unlock = unlockOf(champ, undefined, dataCache.lookupChampion);
  const traits: TraitRef[] = Array.isArray(champ.traits) ? champ.traits : [];
  const st: Partial<ChampionStats> = stats ?? champ.stats ?? {};
  const tierText = tierLabel(tier);
  const regionText = regionLabel(region);
  const tiles: StatTile[] = [
    { label: '场次', value: int(st.totalCount), title: '样本对局数（totalCount）' },
    { label: '平均名次', value: fixed(st.avgPlacement, 2), title: '平均名次（越低越好）' },
    { label: '前四率', value: pct(st.top4Rate), title: '前四率（top4Rate）' },
    { label: '吃鸡率', value: pct(st.winRate), title: '吃鸡率（winRate）' },
  ];

  return (
    <section className={['card', 'champ-hero', variant === 'rec' ? 'rec-champ-hero' : ''].filter(Boolean).join(' ')}>
      <div className="champ-hero-main">
        <span
          className="champ-hero-avatar-wrap"
          title={unlock.length ? `解锁条件：${unlock.join('；')}` : undefined}
        >
          <span className={['champ-hero-avatar', costCls, unlock.length ? 'is-unlock' : ''].filter(Boolean).join(' ')}>
            <SafeImg src={champ.imageUrl} alt={name} className="champ-hero-img" />
          </span>
          {unlock.length ? (
            <span className="unlock-badge" aria-hidden="true">
              解
            </span>
          ) : null}
        </span>
        <div className="champ-hero-info">
          <h2 className="champ-hero-name">{name}</h2>
          <div className="champ-hero-tags">
            <Tag variant="cost">{costText}</Tag>
            {role ? <Tag variant="role">{role}</Tag> : null}
            {tierText ? <Tag>段位 {tierText}</Tag> : null}
          </div>
        </div>
      </div>
      {unlock.length ? <UnlockNote unlock={unlock} variant="champion" /> : null}
      {traits.length ? (
        <div className="trait-list champ-hero-traits">
          {traits.map((trait, index) => (
            <TraitChip key={trait?.key ?? `trait-${index}`} trait={trait} showCount={false} />
          ))}
        </div>
      ) : null}
      <div className="divider" />
      <div className="section-head">
        <h3 className="section-title">综合统计</h3>
        {regionText ? <span className="section-meta muted">区域 {regionText}</span> : null}
      </div>
      <StatsGrid tiles={tiles} className="champ-stat-grid" />
    </section>
  );
}
