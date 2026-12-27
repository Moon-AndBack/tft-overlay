import { memo } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { FavoriteEntry } from '../../types';
import { asText, formatDateTime } from '../../lib/format';
import { tierKey } from '../../lib/tier';
import { compStatTiles } from '../../lib/compModel';
import { Button } from '../../components/ui/Button';
import { CompTags } from '../../components/data/CompTags';
import { StatsGrid } from '../../components/data/StatsGrid';
import { TierBadge } from '../../components/data/TierBadge';
import { UnitStrip } from '../../components/data/UnitStrip';

export interface FavoriteCardProps {
  entry: FavoriteEntry;
  busy: boolean;
  onOpen: (entry: FavoriteEntry) => void;
  onRemove: (id: string) => void;
  /**
   * memo 依赖：英雄列表缓存写入时间戳。英雄数据静默预热完成后变化，
   * 使卡片重渲染并刷新 UnitStrip/UnitAvatar 的技能 tooltip（其余状态更新仍跳过）。
   */
  dataRevision?: number;
}

/**
 * 收藏卡片（对齐旧 favCardHtml）：Tier 徽章 + 名称/标签/收藏时间 + 移除按钮 + 统计 + 前 8 头像。
 * 整卡可点/键盘 Enter·Space 打开详情；移除按钮阻止冒泡。
 */
export const FavoriteCard = memo(function FavoriteCard({
  entry,
  busy,
  onOpen,
  onRemove,
  dataRevision = 0,
}: FavoriteCardProps) {
  // 仅作为 memo 依赖参与浅比较，不参与展示。
  void dataRevision;
  const comp = entry.comp;
  const id = asText(comp.id);
  const name = asText(comp.name) || '未命名阵容';
  const tierK = tierKey(comp.tier);
  const units = Array.isArray(comp.units) ? comp.units : [];
  const saved = entry.savedAt ? '收藏于 ' + formatDateTime(entry.savedAt) : '收藏时间未知';

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen(entry);
  };

  const handleRemove = (event: MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    onRemove(id);
  };

  const handleView = (event: MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    onOpen(entry);
  };

  return (
    <article
      className={`comp-card fav-card tier-edge-${tierK || 'none'}`}
      data-comp-id={id}
      role="button"
      tabIndex={0}
      aria-label={`${name}，点击查看详情`}
      onClick={() => onOpen(entry)}
      onKeyDown={handleKeyDown}
    >
      <div className="comp-card-head">
        <TierBadge tier={comp.tier} size="md" />
        <div className="comp-card-title">
          <h3 className="comp-name">{name}</h3>
          <div className="comp-tags">
            <CompTags comp={comp} />
          </div>
          <div className="fav-saved muted" title={entry.savedAt || ''}>
            {saved}
          </div>
        </div>
        <div className="comp-card-actions">
          <Button variant="ghost" size="xs" title="查看阵容详情" onClick={handleView}>
            查看
          </Button>
          <Button variant="danger-ghost" size="xs" title="移除该收藏" disabled={busy} onClick={handleRemove}>
            移除
          </Button>
        </div>
      </div>
      <StatsGrid tiles={compStatTiles(comp.stats)} className="stat-grid-card" />
      {units.length ? <UnitStrip units={units} limit={8} /> : null}
    </article>
  );
});
