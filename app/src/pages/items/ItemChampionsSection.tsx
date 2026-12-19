import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ItemDetailChampion, ItemDetailResponse } from '../../types';
import { asArray, asText, fixed, formatDateTime, int, pct } from '../../lib/format';
import { regionLabel, tierLabel } from '../../lib/labels';
import { itemDetailCacheHint, itemDetailSourceText } from '../../lib/mcp';
import { Button, SectionTitle, StateBlock } from '../../components/ui';
import { McpHeroRow, StatsGrid } from '../../components/data';
import type { StatTile } from '../../components/data';

/** 适配英雄初始展示条数（超出后可展开全部）。 */
export const ITEM_CHAMPION_TOP_N = 10;

export interface ItemChampionsSectionProps {
  itemKey: string;
  loading: boolean;
  error: string | null;
  data: ItemDetailResponse | null;
  onRetry: () => void;
}

/** 装备统计摘要：StatsGrid 展示场次/吃鸡率/前四率/平均名次，下方展示版本/段位/区域/缓存时间。 */
function ItemDetailSummary({ data }: { data: ItemDetailResponse }) {
  const stats = data.stats && typeof data.stats === 'object' ? data.stats : null;
  const meta = data.meta && typeof data.meta === 'object' ? data.meta : null;
  const cache = data.cache && typeof data.cache === 'object' ? data.cache : null;
  if (!stats) return null;

  const tiles: StatTile[] = [
    { label: '场次', value: int(stats.totalCount), title: '样本对局数（totalCount）' },
    { label: '吃鸡率', value: pct(stats.winRate), title: '吃鸡率（winRate）' },
    { label: '前四率', value: pct(stats.top4Rate), title: '前四率（top4Rate）' },
    { label: '平均名次', value: fixed(stats.avgPlacement, 2), title: '平均名次（avgPlacement，越低越好）' },
  ];

  const metaParts: string[] = [];
  if (meta) {
    const version = asText(meta.version);
    if (version) metaParts.push(`版本 ${version}`);
    const tier = tierLabel(meta.tier);
    if (tier) metaParts.push(`段位 ${tier}`);
    const region = regionLabel(meta.region);
    if (region) metaParts.push(`区域 ${region}`);
  }
  const cachedAt = cache ? asText(cache.cachedAt) : '';
  if (cachedAt) {
    metaParts.push(`${cache && cache.fromCache ? '缓存于' : '更新于'} ${formatDateTime(cachedAt)}`);
  }

  return (
    <div className="item-detail-summary">
      <StatsGrid tiles={tiles} className="item-detail-stats" />
      {metaParts.length ? <div className="item-detail-summary-meta muted">{metaParts.join(' · ')}</div> : null}
    </div>
  );
}

/** 装备详情「适配英雄排行（op.gg）」区块：统计摘要 + 适配英雄列表（展示组件，数据由 ItemDetailView 的 useItemDetail 提供）。 */
export function ItemChampionsSection({
  itemKey,
  loading,
  error,
  data,
  onRetry,
}: ItemChampionsSectionProps) {
  const [showAll, setShowAll] = useState(false);
  const loadingView = loading || (!error && (data === null || typeof data !== 'object'));
  const loadedData = !loadingView && !error && data && typeof data === 'object' ? data : null;
  const list = loadedData ? asArray<ItemDetailChampion>(loadedData.champions) : [];
  const shown = showAll ? list : list.slice(0, ITEM_CHAMPION_TOP_N);

  let metaText: string;
  if (loadingView) metaText = '加载中…';
  else if (error) metaText = '加载失败';
  else metaText = list.length ? `${list.length} 名英雄` : '暂无数据';

  const hint = loadedData ? itemDetailCacheHint(loadedData.cache, loadedData.meta) : null;
  const sourceKey = loadedData && asText(loadedData.itemKey) ? loadedData.itemKey : itemKey;

  let body: ReactNode;
  if (loadingView) {
    body = (
      <StateBlock
        kind="loading"
        className="item-mcp-loading"
        loadingText="正在加载适配英雄数据…"
      />
    );
  } else if (error) {
    body = (
      <StateBlock
        kind="error"
        inline
        className="item-mcp-error"
        title="加载适配英雄失败"
        description={error}
        actionLabel="重试"
        onAction={onRetry}
      />
    );
  } else if (!list.length) {
    body = (
      <StateBlock
        kind="empty"
        inline
        className="item-mcp-empty"
        title="暂无该装备的适配英雄数据"
        description="op.gg 装备详情未返回该装备的适配英雄统计，可稍后重试或换一件装备查看。"
        actionLabel="重试"
        onAction={onRetry}
      />
    );
  } else {
    body = (
      <>
        <ol className="item-mcp-list">
          {shown.map((entry, index) => (
            <McpHeroRow
              key={`${asText(entry && entry.key) || asText(entry && entry.characterId) || 'champ'}-${index}`}
              entry={entry}
              index={index}
              variant="item"
            />
          ))}
        </ol>
        {list.length > ITEM_CHAMPION_TOP_N ? (
          <div className="item-mcp-more-row">
            <Button variant="ghost" size="xs" onClick={() => setShowAll((prev) => !prev)}>
              {showAll ? '收起' : `展开更多（共 ${list.length} 名）`}
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <section className="detail-section card-soft item-mcp-section" id="item-mcp-section">
      <SectionTitle title="适配英雄排行（op.gg）" meta={metaText} />
      {loadedData ? <ItemDetailSummary data={loadedData} /> : null}
      <div className="item-mcp-body">{body}</div>
      <div className="item-mcp-source muted">
        {itemDetailSourceText(sourceKey)}
        {hint && hint.text ? (
          <span className={`item-mcp-cache${hint.fromCache ? ' is-warn' : ''}`}>
            {' · '}
            {hint.text}
          </span>
        ) : null}
      </div>
    </section>
  );
}
