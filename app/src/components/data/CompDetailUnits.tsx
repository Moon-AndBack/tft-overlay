import type { Comp, ItemRef, Unit } from '../../types';
import { asNumber, asText, roleLabel } from '../../lib/format';
import { groupUnitsByRole } from '../../lib/tier';
import { unlockOf } from '../../lib/unlock';
import { dataCache } from '../../lib/dataCache';
import { appendChampionAbility } from '../../lib/tooltip';
import { SectionTitle } from '../ui/SectionTitle';
import { SafeImg } from '../ui/SafeImg';
import { Tag } from '../ui/Tag';
import { UnitAvatar } from './UnitAvatar';
import { UnlockNote } from './UnlockNote';

export interface DetailUnitCardProps {
  unit: Unit;
  /** 灵活位单位追加“灵活位”标注 tag */
  isFlex?: boolean;
}

function DetailItem({ item }: { item: ItemRef }) {
  const name = asText(item?.name) || '装备';
  return (
    <span className="detail-item" title={name}>
      <SafeImg src={item?.imageUrl} alt={name} className="item-icon" />
      <span className="detail-item-name">{name}</span>
    </span>
  );
}

/** 详情单位卡（旧 components.detailUnitHtml）：头像、名称、星级、费用/核心/职业标签、解锁块、推荐装备。 */
export function DetailUnitCard({ unit, isFlex = false }: DetailUnitCardProps) {
  const u: Partial<Unit> = unit && typeof unit === 'object' ? unit : {};
  const name = asText(u.name) || '未知';
  let star = Math.floor(asNumber(u.star, 1));
  if (!Number.isFinite(star) || star < 1) star = 1;
  if (star > 3) star = 3;
  const core = !!u.isCore;
  const items: ItemRef[] = Array.isArray(u.items) ? u.items : [];
  const cost = Math.round(asNumber(u.cost, 0));
  const role = roleLabel(u.role);
  const unlock = unlockOf(u, undefined, dataCache.lookupChampion);
  const unlockJoins = unlock.join('；');
  const baseTip = name + (core ? ' · 核心' : '') + ' · ' + star + '星' + (unlock.length ? ' · 解锁：' + unlockJoins : '');
  // 卡片根用 data-tooltip（不占 title）：空白/文本区域悬停显示 名称/星级/核心/解锁 + 技能；
  // 内部头像、星级、解锁块、装备各自保留独立 title，closest 优先命中子元素，不会两层叠加。
  const tip = appendChampionAbility(baseTip, u.key);

  return (
    <div
      className={['detail-unit', core ? 'is-core' : '', unlock.length ? 'is-unlock' : ''].filter(Boolean).join(' ')}
      data-tooltip={tip}
    >
      <div className="detail-unit-head">
        <UnitAvatar unit={u} size="lg" showStar={false} showCore={core} />
        <div className="detail-unit-info">
          <div className="detail-unit-name">
            <span className="detail-unit-name-text">{name}</span>
            <span className="detail-unit-stars" title={`${star} 星`}>
              {'★'.repeat(star)}
            </span>
          </div>
          <div className="detail-unit-meta">
            <Tag variant="cost">{cost} 费</Tag>
            {core ? <Tag variant="core">核心</Tag> : null}
            <Tag variant="role">{role}</Tag>
            {isFlex ? <Tag>灵活位</Tag> : null}
          </div>
          {unlock.length ? <UnlockNote unlock={unlock} variant="inline" /> : null}
        </div>
      </div>
      {items.length ? (
        <div className="detail-items">
          {items.map((item, index) => (
            <DetailItem key={`${item?.key || 'item'}-${index}`} item={item} />
          ))}
        </div>
      ) : (
        <div className="detail-unit-noitems muted">无推荐装备</div>
      )}
    </div>
  );
}

export interface CompDetailUnitsProps {
  comp: Comp;
}

/** 阵容详情单位区：主力棋子按 carry / tank / other 分组 + 灵活位区块。 */
export function CompDetailUnits({ comp }: CompDetailUnitsProps) {
  const units: Unit[] = Array.isArray(comp?.units) ? comp.units : [];
  const flexUnits: Unit[] = Array.isArray(comp?.flexUnits) ? comp.flexUnits : [];
  const groups = groupUnitsByRole(units);

  return (
    <>
      <section className="detail-section card-soft">
        <SectionTitle title="主力棋子" meta={`${units.length} 个`} />
        {units.length ? (
          groups.map((group) => (
            <div className="unit-group" key={group.key}>
              <div className="unit-group-title">
                <span className={`role-pill role-${group.key}`}>{group.label}</span>
                <span className="muted">{group.units.length}</span>
              </div>
              <div className="detail-unit-list">
                {group.units.map((unit, index) => (
                  <DetailUnitCard key={`${group.key}-${unit?.key || 'unit'}-${index}`} unit={unit} />
                ))}
              </div>
            </div>
          ))
        ) : (
          <div className="muted">暂无棋子数据</div>
        )}
      </section>
      {flexUnits.length ? (
        <section className="detail-section card-soft">
          <SectionTitle title="灵活位" meta={`${flexUnits.length} 个 · 可视局势替换`} />
          <div className="detail-unit-list">
            {flexUnits.map((unit, index) => (
              <DetailUnitCard key={`flex-${unit?.key || 'unit'}-${index}`} unit={unit} isFlex />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
