import { memo, useMemo } from 'react';
import type { Item, ItemRef } from '../../types';
import { asArray, asText } from '../../lib/format';
import { sanitizeGameText } from '../../lib/gameText';
import { SafeImg, SectionTitle, StateBlock } from '../../components/ui';
import { filterItemsByName, groupItemsByCategory } from './itemCraftLogic';
import { ItemRecipeIcons } from './ItemRecipeIcons';

export interface ItemsGuideListProps {
  items: readonly Item[];
  search: string;
  onClearSearch: () => void;
  onOpen: (key: string) => void;
}

interface GuideItemRowProps {
  item: Item;
  onOpen: (key: string) => void;
}

const GuideItemRow = memo(function GuideItemRow({ item, onOpen }: GuideItemRowProps) {
  const key = asText(item.key);
  const name = asText(item.name) || '未知装备';
  const refs = asArray<ItemRef | null | undefined>(item.components);
  const compNames = refs
    .map((c) => asText(c && c.name))
    .filter(Boolean)
    .join(' + ');
  const desc = sanitizeGameText(asText(item.description));
  return (
    <button type="button" className="item-row" onClick={() => onOpen(key)}>
      <SafeImg src={item.imageUrl} alt={name} className="item-row-icon" />
      <span className="item-row-main">
        <span className="item-row-name-line">
          <span className="item-row-name">{name}</span>
          {refs.length ? (
            <span className="item-row-recipe-mini" title={compNames}>
              <ItemRecipeIcons components={item.components} />
            </span>
          ) : null}
          {item.isUncraftable ? <span className="tag tag-warn">不可合成</span> : null}
        </span>
        {refs.length && compNames ? <span className="item-row-recipe-names">{compNames}</span> : null}
        {desc ? <span className="item-row-desc">{desc}</span> : null}
      </span>
      <span className="item-row-arrow" aria-hidden="true">
        ›
      </span>
    </button>
  );
});

/** 全部装备：按搜索过滤 + 固定类别顺序分组 + 空结果提示。 */
export function ItemsGuideList({ items, search, onClearSearch, onOpen }: ItemsGuideListProps) {
  const all = useMemo(() => asArray<Item>(items), [items]);
  const rawQ = search.trim();
  const filtered = useMemo(() => filterItemsByName(all, rawQ), [all, rawQ]);
  const groups = useMemo(() => groupItemsByCategory(filtered), [filtered]);
  const meta = rawQ
    ? `搜索「${rawQ}」：${filtered.length} / ${all.length} 件`
    : `共 ${all.length} 件 · 按类别分组`;

  let body;
  if (!filtered.length) {
    body = (
      <StateBlock
        kind="empty"
        title="没有匹配的装备"
        description={`没有找到名称包含「${rawQ}」的装备。`}
        actionLabel="清空搜索"
        onAction={onClearSearch}
      />
    );
  } else {
    body = groups.map((g) => (
      <section key={g.key} className="items-group" data-category={g.key}>
        <div className="items-group-head">
          <span className="items-group-title">{g.label}</span>
          <span className="items-group-count">{g.items.length} 件</span>
        </div>
        <div className="items-group-list">
          {g.items.map((it, index) => (
            <GuideItemRow key={it.key || index} item={it} onOpen={onOpen} />
          ))}
        </div>
      </section>
    ));
  }

  return (
    <section className="items-all-section">
      <SectionTitle className="items-all-head" title="全部装备" meta={meta} />
      {body}
    </section>
  );
}
