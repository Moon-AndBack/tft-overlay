import { memo } from 'react';
import type { Champion, TraitRef } from '../../types';
import { asText } from '../../lib/format';
import { filterHeroesByNameTraits } from '../../lib/championSearch';
import { costClassFor } from '../../lib/cost';
import { unlockOf } from '../../lib/unlock';
import { dataCache } from '../../lib/dataCache';
import { SearchBox } from '../ui/SearchBox';
import { SafeImg } from '../ui/SafeImg';

export interface HeroPickerProps {
  heroes: readonly Champion[];
  query: string;
  onQueryChange: (value: string) => void;
  placeholder?: string;
  inputId?: string;
  ariaLabel?: string;
  selectedKeys: readonly string[];
  onPick: (key: string) => void;
}

interface HeroPickTileProps {
  champ: Champion;
  selected: boolean;
  onPick: (key: string) => void;
}

/**
 * 单个英雄格：费用色头像 + 解锁角标、名称与选中 ✓。
 * memo 化：搜索词变化时未受影响的格子保持原引用，跳过重渲染（unlockOf / costClassFor 开销不重复）。
 */
const HeroPickTile = memo(function HeroPickTile({ champ, selected: isSelected, onPick }: HeroPickTileProps) {
  const key = asText(champ.key);
  const name = asText(champ.name) || '未知英雄';
  const traits: TraitRef[] = Array.isArray(champ.traits) ? champ.traits : [];
  const traitText = traits
    .slice(0, 2)
    .map((trait) => asText(trait?.name))
    .filter(Boolean)
    .join(' · ');
  const costCls = costClassFor(champ, dataCache.lookupChampion);
  const unlock = unlockOf(champ, undefined, dataCache.lookupChampion);
  const unlockJoins = unlock.join('；');
  const pickTip = name + (traitText ? ` · ${traitText}` : '') + (unlock.length ? ` · 解锁：${unlockJoins}` : '');

  return (
    <button
      type="button"
      className={['rec-hero-pick', isSelected ? 'is-selected' : '', unlock.length ? 'is-unlock' : '']
        .filter(Boolean)
        .join(' ')}
      data-key={key}
      aria-pressed={isSelected}
      title={pickTip}
      onClick={() => onPick(key)}
    >
      <span className="rec-hero-pick-avatar" title={unlock.length ? `解锁条件：${unlockJoins}` : undefined}>
        <SafeImg
          src={champ.imageUrl}
          alt={name}
          className={['rec-hero-pick-img', costCls].filter(Boolean).join(' ')}
        />
        {unlock.length ? (
          <span className="unlock-badge" aria-hidden="true">
            解
          </span>
        ) : null}
      </span>
      <span className="rec-hero-pick-name">{name}</span>
      {isSelected ? (
        <span className="rec-hero-pick-check" aria-hidden="true">
          ✓
        </span>
      ) : null}
    </button>
  );
});

/** 英雄选择器：SearchBox + .rec-picker-list 网格（.rec-hero-pick 按钮：费用色头像+解锁角标、名称、选中 ✓）。 */
export function HeroPicker({
  heroes,
  query,
  onQueryChange,
  placeholder,
  inputId,
  ariaLabel,
  selectedKeys,
  onPick,
}: HeroPickerProps) {
  const list = filterHeroesByNameTraits(heroes, query);
  const selected = Array.isArray(selectedKeys) ? selectedKeys : [];

  return (
    <>
      <SearchBox
        id={inputId}
        value={query}
        onChange={onQueryChange}
        onClear={() => onQueryChange('')}
        placeholder={placeholder ?? '搜索英雄名或羁绊…'}
        ariaLabel={ariaLabel ?? '搜索英雄'}
      />
      <div className="rec-picker-list">
        {list.length ? (
          list.map((champ, index) => {
            const key = asText(champ.key);
            return (
              <HeroPickTile
                key={key || `hero-${index}`}
                champ={champ}
                selected={selected.includes(key)}
                onPick={onPick}
              />
            );
          })
        ) : (
          <div className="rec-picker-empty muted">没有匹配的英雄，试试其他关键词。</div>
        )}
      </div>
    </>
  );
}
