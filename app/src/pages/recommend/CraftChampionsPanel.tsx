/**
 * A 子标签 · 装备适配英雄（op.gg 装备详情）按需展开面板：
 * 默认收起不请求；展开由 useItemDetailMap 懒加载；支持重试 / 前 5 名 / 展开更多 / 来源与缓存提示。
 */
import type { ItemDetailChampion } from '../../types';
import { asArray } from '../../lib/format';
import { itemDetailCacheHint, itemDetailSourceText } from '../../lib/mcp';
import { McpHeroRow } from '../../components/data';
import { Button } from '../../components/ui';
import type { ItemDetailEntry } from '../../state/hooks/useItemDetail';

export const DETAIL_TOP_N = 5;

export interface CraftChampionsPanelProps {
  itemKey: string;
  entry: ItemDetailEntry | null;
  onToggle: (key: string) => void;
  onToggleMore: (key: string) => void;
  onRetry: (key: string) => void;
}

export function CraftChampionsPanel({
  itemKey,
  entry,
  onToggle,
  onToggleMore,
  onRetry,
}: CraftChampionsPanelProps) {
  const key = typeof itemKey === 'string' ? itemKey.trim() : '';
  if (!key) return null;
  const open = !!entry?.open;
  const loading = !!entry?.loading;
  const error = entry?.error ?? null;
  const list: ItemDetailChampion[] = entry?.data ? asArray<ItemDetailChampion>(entry.data.champions) : [];
  const showAll = !!entry?.showAll;
  const shown = showAll ? list : list.slice(0, DETAIL_TOP_N);
  const note = itemDetailCacheHint(entry?.data?.cache, entry?.data?.meta);
  const sourceKey = entry?.data?.itemKey || key;

  return (
    <div className="rec-mcp" data-mcp-key={key}>
      <Button
        variant="ghost"
        size="xs"
        className={['rec-mcp-toggle', open ? 'is-active' : ''].filter(Boolean).join(' ')}
        aria-expanded={open}
        title={open ? '收起 op.gg 适配英雄' : `点击加载 op.gg 适配英雄（Top ${DETAIL_TOP_N}）`}
        onClick={() => onToggle(key)}
      >
        <span className="rec-mcp-toggle-label">适配英雄（op.gg）</span>
        <span className="rec-mcp-toggle-arrow" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </Button>
      {open ? (
        <div className="rec-mcp-panel">
          {loading ? (
            <div className="loading-state rec-mcp-loading" role="status" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              <span>正在加载适配英雄…</span>
            </div>
          ) : error ? (
            <div className="rec-mcp-state rec-mcp-error">
              <span className="rec-mcp-error-text">加载失败：{error}</span>
              <Button variant="primary" size="xs" onClick={() => onRetry(key)}>
                重试
              </Button>
            </div>
          ) : (
            <>
              {!list.length ? (
                <div className="rec-mcp-state rec-mcp-empty muted">暂无该装备的适配英雄数据</div>
              ) : (
                <>
                  <div className="rec-mcp-list">
                    {shown.map((row, index) => (
                      <McpHeroRow
                        key={`${row?.key || row?.characterId || 'champ'}-${index}`}
                        entry={row}
                        index={index}
                        variant="rec"
                      />
                    ))}
                  </div>
                  {list.length > DETAIL_TOP_N ? (
                    <div className="rec-mcp-more-row">
                      <Button variant="ghost" size="xs" onClick={() => onToggleMore(key)}>
                        {showAll ? '收起' : `展开更多（共 ${list.length} 名）`}
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
              <div className="rec-mcp-source muted">
                {itemDetailSourceText(sourceKey)}
                {note.text ? (
                  <span className={['rec-mcp-cache', note.fromCache ? 'is-warn' : ''].filter(Boolean).join(' ')}>
                    {' · '}
                    {note.text}
                  </span>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
