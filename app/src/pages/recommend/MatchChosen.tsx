/**
 * C 子标签 · 已选英雄 chips（可移除 / 清空，费用色头像与解锁 tooltip）。
 */
import type { Champion } from '../../types';
import { asText } from '../../lib/format';
import { costClassFor } from '../../lib/cost';
import { dataCache } from '../../lib/dataCache';
import { unlockOf } from '../../lib/unlock';
import { Button, SafeImg } from '../../components/ui';

export interface MatchChosenProps {
  selectedKeys: readonly string[];
  champs: readonly Champion[];
  onRemove: (key: string) => void;
  onClear: () => void;
}

export function MatchChosen({ selectedKeys, champs, onRemove, onClear }: MatchChosenProps) {
  if (!selectedKeys.length) {
    return (
      <div className="rec-chosen-empty muted">
        尚未选择英雄。点击上方英雄即可加入，实时计算阵容匹配度。
      </div>
    );
  }

  const map = new Map<string, Champion>();
  for (const c of champs) {
    if (c && typeof c === 'object') {
      const key = asText(c.key);
      if (key) map.set(key, c);
    }
  }

  return (
    <>
      <div className="rec-chosen-chips">
        {selectedKeys.map((key, index) => {
          const lookup = map.get(key) ?? dataCache.lookupChampion(key);
          const name = (lookup && asText(lookup.name)) || key;
          const costCls = costClassFor(lookup, dataCache.lookupChampion);
          const unlock = unlockOf(lookup, undefined, dataCache.lookupChampion);
          const chipTip = name + (unlock.length ? ` · 解锁：${unlock.join('；')}` : '');
          return (
            <span
              className="rec-chosen-chip"
              key={`${key}-${index}`}
              title={unlock.length ? chipTip : undefined}
            >
              <SafeImg
                src={lookup?.imageUrl}
                alt={name}
                className={['item-icon', costCls].filter(Boolean).join(' ')}
              />
              <span className="rec-chosen-name">{name}</span>
              <button
                type="button"
                className="rec-chosen-remove"
                aria-label={`移除 ${name}`}
                title="移除"
                onClick={() => onRemove(key)}
              >
                ×
              </button>
            </span>
          );
        })}
      </div>
      <div className="rec-chosen-foot">
        <span className="muted">已选 {selectedKeys.length} 个英雄</span>
        <Button variant="ghost" size="xs" onClick={onClear}>
          清空已选
        </Button>
      </div>
    </>
  );
}
