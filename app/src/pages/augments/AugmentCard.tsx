import { memo } from 'react';
import { SafeImg } from '../../components/ui';
import { asText } from '../../lib/format';
import { sanitizeGameText } from '../../lib/gameText';
import type { Augment } from '../../types';
import { rarityKey, rarityLabel, tierClassName, tierLabelText } from './augmentLogic';

export interface AugmentCardProps {
  augment: Partial<Augment> | null | undefined;
}

/** 强化符文卡片：图标 + 名称 + OP.GG 编辑评级徽章 + 稀有度 + 清洗后的描述（对齐旧 augCardHtml）。 */
export const AugmentCard = memo(function AugmentCard({ augment }: AugmentCardProps) {
  const name = asText(augment?.name) || '未命名符文';
  const description = sanitizeGameText(asText(augment?.description));
  const tierCls = tierClassName(augment?.opTier);
  const tierLabel = tierLabelText(augment?.opTier);
  const rKey = rarityKey(augment?.rarity);
  const rLabel = rarityLabel(augment?.rarity);
  const imageUrl = asText(augment?.imageUrl);

  return (
    <article className={`aug-card aug-edge-${tierCls}`}>
      <div className="aug-card-head">
        <SafeImg src={imageUrl} alt={name} className="aug-icon" />
        <div className="aug-card-title">
          <h4 className="aug-name">{name}</h4>
          <div className="aug-tags">
            <span className={`aug-tier-badge aug-tier-${tierCls}`} title="OP.GG 编辑评级">
              {tierLabel}
            </span>
            <span className={`aug-rarity aug-rarity-${rKey}`}>{rLabel}</span>
          </div>
        </div>
      </div>
      {description ? (
        <div className="aug-desc selectable">{description}</div>
      ) : (
        <div className="aug-desc muted">暂无描述</div>
      )}
    </article>
  );
});
