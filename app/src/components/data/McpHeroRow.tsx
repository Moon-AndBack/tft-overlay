import type { ItemDetailChampion } from '../../types';
import { asText, fixed, int, pct } from '../../lib/format';
import { resolveMcpChampion } from '../../lib/mcp';
import { dataCache } from '../../lib/dataCache';
import { SafeImg } from '../ui/SafeImg';

export interface McpHeroRowProps {
  entry: ItemDetailChampion;
  index: number;
  /** item=装备页排行（li.item-mcp-row，含场次）；rec=合成推荐页（div.rec-mcp-row，不含场次） */
  variant: 'item' | 'rec';
}

interface McpStatProps {
  prefix: string;
  label: string;
  value: string;
  title: string;
  tone?: 'win' | 'top4';
}

function McpStat({ prefix, label, value, title, tone }: McpStatProps) {
  return (
    <span className={`${prefix}-stat`} title={title}>
      <span className={`${prefix}-stat-label`}>{label}</span>
      <strong className={[`${prefix}-stat-value`, tone ? `is-${tone}` : ''].filter(Boolean).join(' ')}>{value}</strong>
    </span>
  );
}

/**
 * 适配英雄行：名次、头像（费用色+解锁角标）、名称、统计；item/rec 变体类名前缀与统计顺序对齐旧页面。
 * 名称 / 头像优先取 op.gg 装备详情条目自带（entry.name / entry.imageUrl），缺失时回退缓存英雄解析。
 */
export function McpHeroRow({ entry, index, variant }: McpHeroRowProps) {
  const e: Partial<ItemDetailChampion> = entry && typeof entry === 'object' ? entry : {};
  const rawId = asText(e.characterId) || asText(e.key);
  const info = resolveMcpChampion(e, dataCache.lookupChampion);
  const displayName = asText(e.name) || info.name;
  const displayImageUrl = asText(e.imageUrl) || info.imageUrl;
  const hasUnlock = info.unlock.length > 0;
  const unlockTip = `${displayName} · 解锁：${info.unlockText}`;
  const tip =
    (displayName && rawId && displayName !== rawId ? `${displayName}（${rawId}）` : displayName) +
    (hasUnlock ? ` · 解锁：${info.unlockText}` : '');
  const rank = index + 1;
  const prefix = variant === 'item' ? 'item-mcp' : 'rec-mcp';
  const avatarCls = [`${prefix}-avatar`, info.costClass].filter(Boolean).join(' ');

  const avatarWrap = (
    <span className={`${prefix}-avatar-wrap`} title={hasUnlock ? unlockTip : undefined}>
      <SafeImg src={displayImageUrl} alt={displayName} className={avatarCls} />
      {hasUnlock ? (
        <span className="unlock-badge" aria-hidden="true">
          解
        </span>
      ) : null}
    </span>
  );

  if (variant === 'item') {
    return (
      <li className="item-mcp-row">
        <span className="item-mcp-rank" title={`按场次排行第 ${rank} 名`}>
          {rank}
        </span>
        {avatarWrap}
        <div className="item-mcp-main">
          <div className="item-mcp-name-line">
            <span className="item-mcp-name" title={tip}>
              {displayName}
            </span>
            <span className="item-mcp-count" title="样本场次（totalCount）">
              {int(e.totalCount)} 场
            </span>
          </div>
          <div className="item-mcp-stats">
            <McpStat prefix="item-mcp" label="吃鸡率" value={pct(e.winRate)} tone="win" title="吃鸡率（winRate）" />
            <McpStat prefix="item-mcp" label="前四率" value={pct(e.top4Rate)} tone="top4" title="前四率（top4Rate）" />
            <McpStat
              prefix="item-mcp"
              label="平均名次"
              value={fixed(e.avgPlacement, 2)}
              title="平均名次（avgPlacement，越低越好）"
            />
          </div>
        </div>
      </li>
    );
  }

  return (
    <div className="rec-mcp-row">
      <span className="rec-mcp-rank" title={`按场次排行第 ${rank} 名`}>
        {rank}
      </span>
      {avatarWrap}
      <div className="rec-mcp-main">
        <div className="rec-mcp-name" title={tip}>
          {displayName}
        </div>
        <div className="rec-mcp-stats">
          <McpStat prefix="rec-mcp" label="前四率" value={pct(e.top4Rate)} tone="top4" title="前四率（top4Rate）" />
          <McpStat prefix="rec-mcp" label="吃鸡率" value={pct(e.winRate)} tone="win" title="吃鸡率（winRate）" />
          <McpStat
            prefix="rec-mcp"
            label="平均名次"
            value={fixed(e.avgPlacement, 2)}
            title="平均名次（avgPlacement，越低越好）"
          />
        </div>
      </div>
    </div>
  );
}
