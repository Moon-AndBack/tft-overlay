import type { Champion } from '../../types';
import { SafeImg, SectionTitle } from '../../components/ui';
import { abilityViewOf, baseStatsEntries } from './championLogic';

export interface ChampionAbilitySectionProps {
  champion: Champion;
}

/** 技能区块：技能图标 + 名称 + 清洗后的描述（sanitizeGameText 去除/替换 %i:...% 占位符）。 */
export function ChampionAbilitySection({ champion }: ChampionAbilitySectionProps) {
  const ability = abilityViewOf(champion);
  if (!ability.name && !ability.description && !ability.imageUrl) return null;
  return (
    <section className="detail-section card-soft champ-ability">
      <SectionTitle title="技能" />
      <div className="champ-ability-head">
        <SafeImg src={ability.imageUrl} alt={ability.name || '技能'} className="champ-ability-icon" />
        <div className="champ-ability-name">{ability.name || '未命名技能'}</div>
      </div>
      {ability.description ? (
        <div className="champ-ability-desc selectable">{ability.description}</div>
      ) : (
        <div className="muted">暂无技能描述</div>
      )}
    </section>
  );
}

export interface ChampionBaseStatsSectionProps {
  champion: Champion;
  detailData: unknown;
}

/** 基础属性区块：字段按多来源探测，全部缺失时不渲染。 */
export function ChampionBaseStatsSection({ champion, detailData }: ChampionBaseStatsSectionProps) {
  const entries = baseStatsEntries(champion, detailData);
  if (!entries.length) return null;
  return (
    <section className="detail-section card-soft champ-base-stats-section">
      <SectionTitle title="基础属性" />
      <div className="champ-base-stats">
        {entries.map((entry) => (
          <span className="champ-base-stat" key={entry.label}>
            <span className="muted">{entry.label}</span>
            <strong>{entry.value}</strong>
          </span>
        ))}
      </div>
    </section>
  );
}
