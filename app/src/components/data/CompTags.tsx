import type { Comp } from '../../types';
import { asNumber } from '../../lib/format';
import { Tag } from '../ui/Tag';

/** CompTags 只读取的字段（Comp 可直接传入）。 */
export type CompTagsComp = Partial<Pick<Comp, 'cost' | 'level' | 'isReroll' | 'difficulty'>>;

export interface CompTagsProps {
  comp: CompTagsComp;
}

/** 阵容小标签组：费用 / 等级 / 重抽或运营。 */
export function CompTags({ comp }: CompTagsProps) {
  const c: CompTagsComp = comp && typeof comp === 'object' ? comp : {};
  const cost = Math.round(asNumber(c.cost, 0));
  const level: unknown = c.level;
  const hasLevel = level !== null && level !== undefined && level !== '';
  const levelText = hasLevel ? String(level) : '—';
  const reroll = !!c.isReroll;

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
    </>
  );
}
