import { memo } from 'react';
import type { Champion } from '../../types';
import { asArray, asNumber, asText, fixed, pct } from '../../lib/format';
import { costClassFor } from '../../lib/cost';
import { unlockOf } from '../../lib/unlock';
import { dataCache } from '../../lib/dataCache';
import { SafeImg, Tag } from '../../components/ui';
import { costLabelOf, isRecord, roleText } from './championLogic';

export interface ChampionCardProps {
  champion: Champion;
  onOpen: (champ: Champion) => void;
}

/** 英雄列表卡片（对齐旧 listCardHtml）：费用色头像环 + 解锁角标、名称/费用/职业、前 4 羁绊、名次/前四/吃鸡。 */
export const ChampionCard = memo(function ChampionCard({ champion, onOpen }: ChampionCardProps) {
  const c: Record<string, unknown> = isRecord(champion) ? champion : {};
  const key = asText(c.key);
  const name = asText(c.name) || '未知英雄';
  const costText = costLabelOf(c.cost);
  const role = roleText(c.role);
  const traits = asArray<unknown>(c.traits);
  const stats: Record<string, unknown> = isRecord(c.stats) ? c.stats : {};
  const hasStats = asNumber(stats.totalCount, 0) > 0;
  const costCls = costClassFor(champion, dataCache.lookupChampion);
  const unlock = unlockOf(champion, undefined, dataCache.lookupChampion);
  const unlockTitle = unlock.length ? `解锁条件：${unlock.join('；')}` : undefined;

  return (
    <button
      type="button"
      className="champ-card"
      data-action="open-champ"
      data-key={key}
      aria-label={`${name}，点击查看详情${unlock.length ? '，需解锁' : ''}`}
      title={unlockTitle}
      onClick={() => onOpen(champion)}
    >
      <span className="champ-card-top">
        <span className="champ-avatar-wrap" title={unlockTitle}>
          <SafeImg
            src={asText(c.imageUrl)}
            alt={name}
            className={costCls ? `champ-avatar ${costCls}` : 'champ-avatar'}
          />
          {unlock.length ? (
            <span className="unlock-badge" aria-hidden="true">
              解
            </span>
          ) : null}
        </span>
        <span className="champ-card-title">
          <span className="champ-name">{name}</span>
          <span className="champ-card-tags">
            <Tag variant="cost">{costText}</Tag>
            {role ? <Tag variant="role">{role}</Tag> : null}
          </span>
        </span>
      </span>
      {traits.length ? (
        <span className="champ-card-traits">
          {traits.slice(0, 4).map((trait, index) => (
            <span className="chip" key={index}>
              {asText(isRecord(trait) ? trait.name : undefined)}
            </span>
          ))}
          {traits.length > 4 ? <span className="chip">+{traits.length - 4}</span> : null}
        </span>
      ) : null}
      {hasStats ? (
        <span className="champ-card-stats">
          <span className="champ-mini">
            <span className="champ-mini-label">名次</span>
            <strong>{fixed(stats.avgPlacement, 2)}</strong>
          </span>
          <span className="champ-mini">
            <span className="champ-mini-label">前四</span>
            <strong>{pct(stats.top4Rate)}</strong>
          </span>
          <span className="champ-mini">
            <span className="champ-mini-label">吃鸡</span>
            <strong>{pct(stats.winRate)}</strong>
          </span>
        </span>
      ) : (
        <span className="champ-no-stats muted">暂无对局统计</span>
      )}
    </button>
  );
});
