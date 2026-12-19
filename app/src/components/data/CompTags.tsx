import type { Comp } from '../../types';
import { asNumber } from '../../lib/format';
import { Tag } from '../ui/Tag';

/** CompTags 只读取的字段（Comp 可直接传入）。 */
export type CompTagsComp = Partial<Pick<Comp, 'cost' | 'level' | 'isReroll' | 'rank' | 'difficulty'>>;

export interface CompTagsProps {
  comp: CompTagsComp;
  /** 是否显示综合排名 #N（默认 true；详情 hero 自行渲染“排名 #N”时可关掉） */
  showRank?: boolean;
}

/** 阵容小标签组：费用 / 等级 / 重抽或运营 / #rank（与旧 compTags + compCardHtml rank 标签一致）。 */
export function CompTags({ comp, showRank = true }: CompTagsProps) {
  const c: CompTagsComp = comp && typeof comp === 'object' ? comp : {};
  const cost = Math.round(asNumber(c.cost, 0));
  const level: unknown = c.level;
  const hasLevel = level !== null && level !== undefined && level !== '';
  const levelText = hasLevel ? String(level) : '—';
  const reroll = !!c.isReroll;
  const rankOk = showRank && typeof c.rank === 'number' && Number.isFinite(c.rank) && c.rank > 0;

  return (
    <>
      <Tag variant="cost" title="阵容总费用">
        费用 {cost}
      </Tag>
      <Tag variant="level" title="推荐等级">
        等级 {levelText}
      </Tag>
      <Tag variant={reroll ? 'reroll' : 'standard'} title={reroll ? '赌狗 / 重抽阵容' : '常规运营阵容'}>
        {reroll ? '重抽' : '运营'}
      </Tag>
      {rankOk ? (
        <Tag variant="rank" title="op.gg 综合排名">
          #{c.rank}
        </Tag>
      ) : null}
    </>
  );
}
