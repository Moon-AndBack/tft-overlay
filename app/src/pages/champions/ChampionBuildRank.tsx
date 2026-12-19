/**
 * 英雄详情 / 合成推荐「出装排行」列表（op.gg 模型）：
 * 套装（builds）/ 单装（singleItems）两个来源 tab；类别多选 chips（OR，固定顺序，只列当前源数据出现类别）；
 * 装备名搜索；4 列排序 + 升/降切换（默认场次降序）；每页 20 条分页。
 */
import { useMemo, useState } from 'react';
import type { ItemBuild, ItemBuildItem } from '../../types';
import { asArray, asText, int, pct } from '../../lib/format';
import { SafeImg, SearchBox, SectionTitle, StateBlock } from '../../components/ui';
import {
  BUILD_EMPTY_DESC,
  BUILD_EMPTY_RESULT_TEXT,
  BUILD_EMPTY_SOURCE_TEXT,
  BUILD_TABS,
  CATEGORY_LABELS,
  DEFAULT_SORT_DIR,
  DEFAULT_SORT_KEY,
  availableCategories,
  buildSourceRows,
  computeBuildView,
  defaultDirForSort,
  findBuildTab,
  formatAvgPlacement,
  normalizeCategories,
} from './buildListLogic';
import type { BuildCategory, BuildSortKey, BuildTabKey, SortDir } from './buildListLogic';

export interface ChampionBuildRankProps {
  detailData: unknown;
}

const SORT_COLUMNS: readonly { key: BuildSortKey; label: string }[] = [
  { key: 'placement', label: '平均名次' },
  { key: 'top4', label: '前四率' },
  { key: 'win', label: '胜率' },
  { key: 'count', label: '场次' },
];

function BuildListRow({
  row,
  tabKey,
  showName,
}: {
  row: ItemBuild;
  tabKey: BuildTabKey;
  showName: boolean;
}) {
  const items = asArray<ItemBuildItem>(row.items);
  return (
    <tr className="build-list-row" data-build-row-tab={tabKey}>
      <td className="build-col-items">
        <span className="build-list-items">
          {items.length ? (
            items.map((item, index) => {
              const name = asText(item?.name) || '装备';
              return (
                <span
                  className={`build-list-item${showName ? ' has-name' : ''}`}
                  title={name}
                  key={`${asText(item?.key) || 'item'}-${index}`}
                >
                  <SafeImg src={item?.imageUrl} alt={name} className="item-icon" />
                  {showName ? <span className="build-list-item-name">{name}</span> : null}
                </span>
              );
            })
          ) : (
            <span className="muted">装备未知</span>
          )}
        </span>
      </td>
      <td className="build-col-num">{formatAvgPlacement(row.avgPlacement)}</td>
      <td className="build-col-num">{pct(row.top4Rate)}</td>
      <td className="build-col-num">{pct(row.winRate)}</td>
      <td className="build-col-num">{int(row.itemCount)}</td>
    </tr>
  );
}

export function ChampionBuildRank({ detailData }: ChampionBuildRankProps) {
  const [tabKey, setTabKey] = useState<BuildTabKey>('builds');
  const [selected, setSelected] = useState<BuildCategory[]>([]);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<BuildSortKey>(DEFAULT_SORT_KEY);
  const [sortDir, setSortDir] = useState<SortDir>(DEFAULT_SORT_DIR);
  const [page, setPage] = useState(1);

  const tab = findBuildTab(tabKey);
  const sourceRows = useMemo(() => buildSourceRows(detailData, tabKey), [detailData, tabKey]);
  const available = useMemo(() => availableCategories(tabKey, sourceRows), [tabKey, sourceRows]);
  const effectiveSelected = useMemo(
    () => normalizeCategories(selected).filter((category) => available.includes(category)),
    [selected, available],
  );
  const view = useMemo(
    () =>
      computeBuildView({
        detail: detailData,
        tab: tabKey,
        categories: effectiveSelected,
        query,
        sortKey,
        sortDir,
        page,
      }),
    [detailData, tabKey, effectiveSelected, query, sortKey, sortDir, page],
  );

  const handleTab = (next: BuildTabKey) => {
    if (next === tabKey) return;
    const nextAvailable = availableCategories(next, buildSourceRows(detailData, next));
    setTabKey(next);
    setSelected((prev) => normalizeCategories(prev).filter((category) => nextAvailable.includes(category)));
    setPage(1);
  };

  const handleCategory = (category: BuildCategory | 'all') => {
    if (category === 'all') {
      setSelected([]);
      setPage(1);
      return;
    }
    setSelected((prev) => {
      const current = normalizeCategories(prev).filter((item) => available.includes(item));
      const next = current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category];
      return normalizeCategories(next);
    });
    setPage(1);
  };

  const handleQueryChange = (value: string) => {
    setQuery(value);
    setPage(1);
  };

  const handleClearQuery = () => {
    setQuery('');
    setPage(1);
  };

  const handleSort = (key: BuildSortKey) => {
    if (key === sortKey) return;
    setSortKey(key);
    setSortDir(defaultDirForSort(key));
    setPage(1);
  };

  const handleToggleDir = () => {
    setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    setPage(1);
  };

  const sourceEmptyText = BUILD_EMPTY_SOURCE_TEXT[tab.key];

  return (
    <section className="detail-section card-soft champ-build-rank" id="champ-build-rank">
      <SectionTitle title="出装排行" meta={`${tab.label} · ${view.total} 条`} />
      <div className="build-list-head">
        <div className="build-list-tabs segmented" role="tablist" aria-label="套装与单装数据分组">
          {BUILD_TABS.map((item) => {
            const active = item.key === tab.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                className={`segment build-list-tab${active ? ' is-active' : ''}`}
                aria-selected={active}
                data-build-tab={item.key}
                onClick={() => handleTab(item.key)}
              >
                {item.label}
                <span className="segment-count">{view.counts[item.key]}</span>
              </button>
            );
          })}
        </div>
        <SearchBox
          id="build-list-search"
          className="build-list-search"
          value={query}
          onChange={handleQueryChange}
          onClear={handleClearQuery}
          placeholder="搜索装备名…"
          ariaLabel="搜索装备"
        />
      </div>
      <div className="build-list-filters">
        <div className="build-category-chips" role="group" aria-label="装备类别筛选">
          <button
            type="button"
            className={`chip build-cat-chip${effectiveSelected.length === 0 ? ' is-active' : ''}`}
            aria-pressed={effectiveSelected.length === 0}
            data-category="all"
            onClick={() => handleCategory('all')}
          >
            全部
          </button>
          {available.map((category) => {
            const active = effectiveSelected.includes(category);
            return (
              <button
                key={category}
                type="button"
                className={`chip build-cat-chip${active ? ' is-active' : ''}`}
                aria-pressed={active}
                data-category={category}
                onClick={() => handleCategory(category)}
              >
                {CATEGORY_LABELS[category]}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="chip build-order-toggle"
          aria-label="切换升降序"
          title="切换升降序"
          onClick={handleToggleDir}
        >
          {sortDir === 'asc' ? '升序 ↑' : '降序 ↓'}
        </button>
      </div>
      <div className="build-list-panel" role="tabpanel" data-build-panel={tab.key}>
        {view.isEmptySource ? (
          <StateBlock
            kind="empty"
            inline
            className="build-list-empty"
            title={sourceEmptyText}
            description={BUILD_EMPTY_DESC}
          />
        ) : view.isEmptyResult ? (
          <StateBlock
            kind="empty"
            inline
            className="build-list-empty"
            title={BUILD_EMPTY_RESULT_TEXT}
            description="当前类别或搜索条件下没有结果，试试清空筛选条件。"
          />
        ) : (
          <>
            <div className="build-table-wrap">
              <table className="build-table">
                <thead>
                  <tr>
                    <th scope="col" className="build-col-items">
                      装备
                    </th>
                    {SORT_COLUMNS.map((column) => {
                      const active = sortKey === column.key;
                      return (
                        <th
                          key={column.key}
                          scope="col"
                          className={`build-col-num${active ? ' is-active' : ''}`}
                          aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                        >
                          <button
                            type="button"
                            className={`build-sort-btn${active ? ' is-active' : ''}`}
                            aria-pressed={active}
                            data-sort-key={column.key}
                            title={`按${column.label}排序`}
                            onClick={() => handleSort(column.key)}
                          >
                            {column.label}
                            {active ? (
                              <span className="build-sort-arrow" aria-hidden="true">
                                {sortDir === 'asc' ? '↑' : '↓'}
                              </span>
                            ) : null}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {view.rows.map((row, index) => (
                    <BuildListRow
                      key={`${tab.key}-${view.start + index}`}
                      row={row}
                      tabKey={tab.key}
                      showName={tab.key === 'items'}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="build-pager">
              <span className="build-pager-total muted">共 {view.total} 条</span>
              <div className="build-pager-controls">
                <button
                  type="button"
                  className="chip build-pager-btn"
                  disabled={view.page <= 1}
                  onClick={() => setPage(view.page - 1)}
                >
                  上一页
                </button>
                <span className="build-pager-info muted">
                  第 {view.page} / {view.totalPages} 页
                </span>
                <button
                  type="button"
                  className="chip build-pager-btn"
                  disabled={view.page >= view.totalPages}
                  onClick={() => setPage(view.page + 1)}
                >
                  下一页
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
