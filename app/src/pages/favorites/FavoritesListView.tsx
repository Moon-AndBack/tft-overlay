/**
 * 收藏页-大数据收藏列表：loading / error / empty / 摘要 + 卡片。
 */
import type { FavoriteEntry } from '../../types';
import { asText } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { StateBlock } from '../../components/ui/StateBlock';
import { FavoriteCard } from './FavoriteCard';

export interface FavoritesListViewProps {
  entries: readonly FavoriteEntry[];
  loading: boolean;
  error: string | null;
  busyIds: ReadonlySet<string>;
  /** 英雄缓存写入时间戳（memo 依赖，缓存更新时刷新卡片 tooltip）。 */
  dataRevision: number;
  onRetry: () => void;
  onGoComps: () => void;
  onCompare: () => void;
  onOpen: (entry: FavoriteEntry) => void;
  onRemove: (id: string) => void;
}

export function FavoritesListView({
  entries,
  loading,
  error,
  busyIds,
  dataRevision,
  onRetry,
  onGoComps,
  onCompare,
  onOpen,
  onRemove,
}: FavoritesListViewProps) {
  if (loading) {
    return (
      <div className="fav-body">
        <StateBlock kind="loading" loadingText="正在读取收藏…" skeletonCount={2} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="fav-body">
        <StateBlock
          kind="error"
          title="读取收藏失败"
          description={error}
          actionLabel="重试"
          onAction={onRetry}
        />
      </div>
    );
  }

  if (!entries.length) {
    return (
      <div className="fav-body">
        <div className="state-box state-empty">
          <div className="state-icon" aria-hidden="true">
            ☆
          </div>
          <div className="state-title">还没有收藏，去阵容页收藏喜欢的阵容吧</div>
          <div className="state-desc">
            在阵容列表或详情页点击「收藏」，收藏的阵容会保存在本地，可随时回来查看或对比。
          </div>
          <Button variant="primary" size="sm" onClick={onGoComps}>
            去阵容页
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="fav-body">
      <div className="fav-list-summary">
        <span className="muted">
          共 <strong>{entries.length}</strong> 个收藏 · 点击卡片或“查看”打开详情
        </span>
        <Button variant="ghost" size="xs" className="fav-compare-entry" onClick={onCompare}>
          阵容对比
        </Button>
      </div>
      <div className="fav-list">
        {entries.map((entry, index) => {
          const id = asText(entry.comp.id);
          return (
            <FavoriteCard
              key={`${id || 'fav'}-${index}`}
              entry={entry}
              busy={busyIds.has(id)}
              onOpen={onOpen}
              onRemove={onRemove}
              dataRevision={dataRevision}
            />
          );
        })}
      </div>
    </div>
  );
}
