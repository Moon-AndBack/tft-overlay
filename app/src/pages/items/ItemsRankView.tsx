import { memo, type ReactNode } from 'react';
import type { ItemStat, ItemStatsResponse } from '../../types';
import { asArray, asText, fixed, int, pct } from '../../lib/format';
import { resolveMcpChampion } from '../../lib/mcp';
import { dataCache } from '../../lib/dataCache';
import { SafeImg, Segmented, StateBlock } from '../../components/ui';
import {
  MIN_RANK_GAMES,
  RANK_CATEGORIES,
  RANK_SORT_OPTIONS,
  countRankCategories,
  defaultDirFor,
  findRankCategory,
  rankItems,
  rankItemsByCategory,
  topStatChampion,
} from './itemRankLogic';
import type { RankSortDir, RankSortKey } from './itemRankLogic';
import { filterItemsByName } from './itemCraftLogic';

export interface ItemsRankViewProps {
  loading: boolean;
  error: string | null;
  data: ItemStatsResponse | null;
  rankCategory: string;
  sortKey: RankSortKey;
  sortDir: RankSortDir;
  search: string;
  onSwitchCategory: (key: string) => void;
  onChangeSort: (key: RankSortKey, dir: RankSortDir) => void;
  onOpenItem: (key: string) => void;
  onRetry: () => void;
  onClearSearch: () => void;
}

function RankHotChampion({ item }: { item: Partial<ItemStat> }) {
  const top = topStatChampion(item);
  if (!top) return null;
  const info = resolveMcpChampion(
    asText(top.characterId) || asText(top.key),
    dataCache.lookupChampion,
  );
  const tip = `热门适配英雄：${info.name}${
    info.unlock.length ? ` · 解锁：${info.unlockText}` : ''
  } · ${int(top.totalCount)} 场`;
  const iconClass = ['item-rank-champ-icon', info.costClass].filter(Boolean).join(' ');
  return (
    <span className="item-rank-champ" title={tip}>
      <SafeImg src={info.imageUrl} alt={info.name} className={iconClass} />
      <span className="item-rank-champ-name">{info.name}</span>
    </span>
  );
}

interface ItemRankRowProps {
  item: ItemStat;
  /** 排名序号；低样本（不足 MIN_RANK_GAMES 场）传 null（无序号、标「低样本」） */
  rank: number | null;
  onOpen: (key: string) => void;
}

const ItemRankRow = memo(function ItemRankRow({ item, rank, onOpen }: ItemRankRowProps) {
  const it: Partial<ItemStat> = item && typeof item === 'object' ? item : {};
  const key = asText(it.key);
  const name = asText(it.name) || '未知装备';
  const ranked = typeof rank === 'number' && rank > 0;
  const topCls = ranked && rank <= 3 ? ' is-top' : '';
  const lowCls = ranked ? '' : ' is-low-sample';
  const metrics = [
    { label: '平均名次', value: fixed(it.avgPlacement, 2), title: '平均名次（avgPlacement，越低越好）' },
    { label: '前四率', value: pct(it.top4Rate), title: '前四率（top4Rate）' },
    { label: '胜率', value: pct(it.winRate), title: '胜率（winRate）' },
    { label: '场次', value: int(it.totalCount), title: '样本对局数（totalCount）' },
  ];
  const rowTitle = ranked
    ? `${name} · 点击查看详情`
    : `${name} · 低样本（不足 ${MIN_RANK_GAMES} 场，不参与排名） · 点击查看详情`;
  const rowAria = ranked
    ? `${name}，排行第 ${rank} 名，点击查看详情`
    : `${name}，低样本不参与排名，点击查看详情`;
  return (
    <button
      type="button"
      className={`item-rank-row${topCls}${lowCls}`}
      data-rank={ranked ? rank : undefined}
      title={rowTitle}
      aria-label={rowAria}
      onClick={() => onOpen(key)}
    >
      {ranked ? (
        <span className={`item-rank-no${topCls}`} aria-hidden="true">
          {rank}
        </span>
      ) : (
        <span className="item-rank-low" title={`不足 ${MIN_RANK_GAMES} 场，不参与排名`}>
          低样本
        </span>
      )}
      <SafeImg src={it.imageUrl} alt={name} className="item-rank-icon" />
      <span className="item-rank-main">
        <span className="item-rank-name-line">
          <span className="item-rank-name">{name}</span>
          <RankHotChampion item={it} />
        </span>
        <span className="item-rank-stats">
          {metrics.map((m) => (
            <span key={m.label} className="item-rank-stat" title={m.title}>
              <span className="item-rank-stat-label">{m.label}</span>
              <strong>{m.value}</strong>
            </span>
          ))}
        </span>
      </span>
      <span className="item-row-arrow" aria-hidden="true">
        ›
      </span>
    </button>
  );
});

/** 装备排行视图（懒加载 opgg_item_stats 的展示层；三态 + 4 分类 tabs + 排序 / 升降序 + ≥1000 场排名列表）。 */
export function ItemsRankView({
  loading,
  error,
  data,
  rankCategory,
  sortKey,
  sortDir,
  search,
  onSwitchCategory,
  onChangeSort,
  onOpenItem,
  onRetry,
  onClearSearch,
}: ItemsRankViewProps) {
  if (error) {
    return (
      <section className="items-rank-section" id="items-rank-section">
        <StateBlock
          kind="error"
          className="items-rank-error"
          title="加载装备排行失败"
          description={error}
          actionLabel="重试"
          onAction={onRetry}
        />
      </section>
    );
  }
  if (loading || !data) {
    return (
      <section className="items-rank-section" id="items-rank-section">
        <StateBlock kind="loading" loadingText="正在加载装备排行…" skeletonCount={2} />
      </section>
    );
  }

  const items = asArray<ItemStat>(data.items);
  const activeCat = findRankCategory(rankCategory);
  const counts = countRankCategories(items);
  const allInCat = rankItemsByCategory(items, activeCat.key);
  const qRaw = search.trim();
  const matched = filterItemsByName(allInCat, qRaw);
  const result = rankItems(matched, { category: activeCat.key, sortKey, sortDir });
  const activeSort = RANK_SORT_OPTIONS.find((o) => o.key === sortKey) ?? RANK_SORT_OPTIONS[0];
  const dirLabel = sortDir === 'asc' ? '升序' : '降序';
  const sortLabel = `按${activeSort.label}${dirLabel}`;

  const tabItems = RANK_CATEGORIES.map((c) => ({
    key: c.key,
    label: c.label,
    title: `${c.label}排行（${sortLabel}）`,
    count: counts[c.key] || 0,
  }));

  let list: ReactNode;
  if (!items.length) {
    list = (
      <StateBlock
        kind="empty"
        inline
        title="暂无装备排行数据"
        description="op.gg 未返回装备统计列表，可稍后点击重试。"
        actionLabel="重试"
        onAction={onRetry}
      />
    );
  } else if (!matched.length) {
    const hasQuery = !!qRaw;
    list = (
      <StateBlock
        kind="empty"
        inline
        title={hasQuery ? '没有匹配的排行装备' : '该分类暂无排行数据'}
        description={
          hasQuery
            ? `当前分类「${activeCat.label}」中没有名称包含「${qRaw}」的装备。`
            : `op.gg 当前分类「${activeCat.label}」暂无统计条目，可切换其它分类查看。`
        }
        actionLabel={hasQuery ? '清空搜索' : undefined}
        onAction={hasQuery ? onClearSearch : undefined}
      />
    );
  } else {
    list = (
      <div className="items-rank-list" role="tabpanel">
        {result.ranked.map(({ item, rank }) => (
          <ItemRankRow
            key={`r-${asText(item.key) || rank}`}
            item={item}
            rank={rank}
            onOpen={onOpenItem}
          />
        ))}
        {result.unranked.map((item, index) => (
          <ItemRankRow
            key={`u-${asText(item.key) || index}`}
            item={item}
            rank={null}
            onOpen={onOpenItem}
          />
        ))}
      </div>
    );
  }

  return (
    <section className="items-rank-section" id="items-rank-section">
      <Segmented
        items={tabItems}
        value={activeCat.key}
        onChange={onSwitchCategory}
        ariaLabel="装备排行分类"
        className="items-rank-tabs"
      />
      <div className="items-rank-sort" role="group" aria-label="排行排序">
        <span className="items-rank-sort-label">排序</span>
        {RANK_SORT_OPTIONS.map((opt) => {
          const active = opt.key === sortKey;
          const nextDir = active
            ? sortDir === 'asc'
              ? 'desc'
              : 'asc'
            : defaultDirFor(opt.key);
          const optionTitle = active
            ? `按${opt.label}${dirLabel}（点击切换方向）`
            : `按${opt.label}${defaultDirFor(opt.key) === 'asc' ? '升序' : '降序'}`;
          return (
            <button
              key={opt.key}
              type="button"
              className={`rank-sort-btn${active ? ' is-active' : ''}`}
              aria-pressed={active}
              title={optionTitle}
              onClick={() => onChangeSort(opt.key, nextDir)}
            >
              {opt.label}
              {active ? (
                <span className="rank-sort-arrow" aria-hidden="true">
                  {sortDir === 'asc' ? '↑' : '↓'}
                </span>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          className="rank-sort-dir"
          aria-label={`当前${dirLabel}，切换为${sortDir === 'asc' ? '降序' : '升序'}`}
          title={`当前按${activeSort.label}${dirLabel}，点击切换为${sortDir === 'asc' ? '降序' : '升序'}`}
          onClick={() => onChangeSort(sortKey, sortDir === 'asc' ? 'desc' : 'asc')}
        >
          {sortDir === 'asc' ? '↑ 升序' : '↓ 降序'}
        </button>
      </div>
      {list}
    </section>
  );
}
