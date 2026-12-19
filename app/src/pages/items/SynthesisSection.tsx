import { Fragment, type ReactNode } from 'react';
import type { Item, ItemRef } from '../../types';
import { asArray, asText } from '../../lib/format';
import { Button, SafeImg, SectionTitle, StateBlock } from '../../components/ui';
import { itemsUsingComponent, pickPairMatches } from './itemCraftLogic';
import { ItemRecipeIcons } from './ItemRecipeIcons';

export interface SynthesisSectionProps {
  components: readonly Item[];
  /** 已选散件 key（按选择顺序，最多 2 个） */
  selected: readonly string[];
  compIndex: Map<string, Item>;
  finished: readonly Item[];
  search: string;
  onPick: (key: string) => void;
  onOpen: (key: string) => void;
  onClear: () => void;
}

interface CompCellProps {
  comp: Item;
  selectedOrder: number;
  onPick: (key: string) => void;
  onOpen: (key: string) => void;
}

function CompCell({ comp, selectedOrder, onPick, onOpen }: CompCellProps) {
  const key = asText(comp.key);
  const name = asText(comp.name) || '未知散件';
  const selected = selectedOrder >= 0;
  return (
    <div className={`item-comp-cell${selected ? ' is-selected' : ''}`}>
      <button
        type="button"
        className="comp-pick-btn"
        aria-pressed={selected}
        title={`${selected ? '取消选择 ' : '选择 '}${name}`}
        onClick={() => onPick(key)}
      >
        <SafeImg src={comp.imageUrl} alt={name} className="comp-pick-icon" />
        {selected ? (
          <span className="comp-pick-order" aria-hidden="true">
            {selectedOrder + 1}
          </span>
        ) : null}
      </button>
      <button
        type="button"
        className="comp-pick-name"
        title={`查看 ${name} 详情`}
        onClick={() => onOpen(key)}
      >
        {name}
      </button>
    </div>
  );
}

interface ResultRowProps {
  item: Item;
  isPair: boolean;
  onOpen: (key: string) => void;
}

function ResultRow({ item, isPair, onOpen }: ResultRowProps) {
  const key = asText(item.key);
  const name = asText(item.name) || '未知装备';
  const refs = asArray<ItemRef | null | undefined>(item.components);
  const compNames = refs
    .map((c) => asText(c && c.name))
    .filter(Boolean)
    .join(' + ');
  return (
    <button
      type="button"
      className={`item-result-row${isPair ? ' is-recipe-match' : ''}`}
      onClick={() => onOpen(key)}
    >
      <SafeImg src={item.imageUrl} alt={name} className="item-result-icon" />
      <span className="item-result-main">
        <span className="item-result-name-line">
          <span className="item-result-name">{name}</span>
          {isPair ? <span className="tag tag-core">配方命中</span> : null}
        </span>
        {compNames ? (
          <span className="item-result-recipe">
            <span className="item-mini-row">
              <ItemRecipeIcons components={item.components} />
            </span>
            <span className="item-result-recipe-names">{compNames}</span>
          </span>
        ) : null}
      </span>
      <span className="item-row-arrow" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** 合成速查：基础散件选择（最多 2）、已选摘要、配方命中高亮结果列表。 */
export function SynthesisSection({
  components,
  selected,
  compIndex,
  finished,
  search,
  onPick,
  onOpen,
  onClear,
}: SynthesisSectionProps) {
  const selectedKeys = selected.slice(0, 2);
  const selectedComps = selectedKeys
    .map((k) => compIndex.get(k))
    .filter((c): c is Item => !!c);
  const pairMatches =
    selectedKeys.length === 2 ? pickPairMatches(finished, selectedKeys[0], selectedKeys[1]) : [];
  const pairKeys = new Set(pairMatches.map((it) => it.key));

  let baseList: Item[] = [];
  if (selectedKeys.length === 1) {
    baseList = itemsUsingComponent(finished, selectedKeys[0]);
  } else if (selectedKeys.length === 2) {
    const seen = new Set<string>();
    selectedKeys.forEach((k) => {
      itemsUsingComponent(finished, k).forEach((it) => {
        if (it && it.key && !seen.has(it.key)) {
          seen.add(it.key);
          baseList.push(it);
        }
      });
    });
  }

  const qRaw = search.trim();
  const q = qRaw.toLowerCase();
  const shown = baseList.slice();
  if (pairKeys.size) {
    shown.sort((a, b) => (pairKeys.has(b.key) ? 1 : 0) - (pairKeys.has(a.key) ? 1 : 0));
  }
  const shownFiltered = q
    ? shown.filter((it) => asText(it.name).toLowerCase().indexOf(q) >= 0)
    : shown;

  let summary: ReactNode;
  if (!selectedKeys.length) {
    summary = (
      <div className="items-craft-hint muted">
        {'点散件'}
        <b>图标</b>
        {'选择：选 1 件列出含它的可合成成装，再选第 2 件高亮两者配方；再次点击取消。点散件'}
        <b>名称</b>
        {'可查看详情。'}
      </div>
    );
  } else {
    const countText =
      selectedKeys.length === 1
        ? `含所选散件可合成 ${baseList.length} 件成装`
        : `配方命中 ${pairMatches.length} 件 · 含所选散件的成装共 ${baseList.length} 件`;
    summary = (
      <>
        <div className="craft-selected-row">
          {selectedComps.map((c, index) => {
            const name = asText(c.name) || '散件';
            return (
              <Fragment key={`${asText(c.key)}-${index}`}>
                {index > 0 ? (
                  <span className="craft-plus" aria-hidden="true">
                    +
                  </span>
                ) : null}
                <span className="craft-sel-chip">
                  <SafeImg src={c.imageUrl} alt={name} className="item-icon" />
                  <span>{name}</span>
                </span>
              </Fragment>
            );
          })}
          {selectedKeys.length === 2 ? (
            <>
              <span className="craft-arrow" aria-hidden="true">
                →
              </span>
              {pairMatches.length ? (
                pairMatches.map((it, index) => (
                  <Fragment key={`${asText(it.key)}-${index}`}>
                    {index > 0 ? ' / ' : null}
                    <strong className="craft-pair-name">{asText(it.name) || '成装'}</strong>
                  </Fragment>
                ))
              ) : (
                <span className="muted">这两件散件没有对应的成装</span>
              )}
            </>
          ) : null}
        </div>
        <div className="craft-summary-row">
          <span className="muted">{countText}</span>
          <Button variant="ghost" size="xs" onClick={onClear}>
            清空选择
          </Button>
        </div>
      </>
    );
  }

  let result: ReactNode = null;
  if (selectedKeys.length) {
    if (!shownFiltered.length) {
      let msg: string;
      if (qRaw) msg = `可合成结果中没有名称包含「${qRaw}」的成装。`;
      else if (selectedKeys.length === 2 && !pairMatches.length) {
        msg = '这两件散件没有直接对应的成装，当前数据中也没有含这两件散件的可合成成装，试试更换其中一件散件。';
      } else msg = '当前散件组合暂无可合成的成装。';
      result = (
        <StateBlock kind="empty" inline title="暂无可展示的合成结果" description={msg} />
      );
    } else {
      const headLabel =
        selectedKeys.length === 2 && pairMatches.length
          ? '配方高亮（优先展示配方命中的成装）'
          : '含所选散件的可合成成装';
      const headText = `${headLabel}（${shownFiltered.length} 件${qRaw ? ` · 搜索「${qRaw}」` : ''}）`;
      result = (
        <>
          <div className="items-craft-result-head muted">{headText}</div>
          <div className="item-result-list">
            {shownFiltered.map((it, index) => (
              <ResultRow key={it.key || index} item={it} isPair={pairKeys.has(it.key)} onOpen={onOpen} />
            ))}
          </div>
        </>
      );
    }
  }

  return (
    <section className="card items-craft-card">
      <SectionTitle title="合成速查" meta={`基础散件 ${components.length} 件`} />
      <div className="items-comp-grid">
        {components.length ? (
          components.map((c, index) => (
            <CompCell
              key={asText(c.key) || index}
              comp={c}
              selectedOrder={selectedKeys.indexOf(asText(c.key))}
              onPick={onPick}
              onOpen={onOpen}
            />
          ))
        ) : (
          <div className="muted">暂无基础散件数据</div>
        )}
      </div>
      <div className="items-craft-summary">{summary}</div>
      {result ? <div className="items-craft-result">{result}</div> : null}
    </section>
  );
}
