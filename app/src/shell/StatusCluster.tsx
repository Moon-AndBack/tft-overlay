import { RefreshIcon } from '../components/ui/icons';
import type { StatusView } from '../lib/statusModel';

export interface StatusClusterProps {
  statusView: StatusView;
  refreshBusy: boolean;
  onRefresh: () => void;
}

/**
 * 标题栏状态指示器 + 刷新按钮（对齐旧 index.html 与 app.js 的 renderStatus DOM/类）。
 * - 外壳：titlebar-status（hasError 时追加 has-error），data-state / title 取 statusView；
 * - 圆点：status-indicator + statusView.dotClass（如 "is-success"），完整状态文本放在 aria-label，title 带 meta 提示；
 * - 刷新：refreshBusy 时 disabled + is-spinning + aria-busy="true"，title 切换为“正在刷新当前页数据…”。
 */
export function StatusCluster({ statusView, refreshBusy, onRefresh }: StatusClusterProps) {
  return (
    <div
      className={statusView.hasError ? 'titlebar-status has-error' : 'titlebar-status'}
      id="titlebar-status"
      data-state={statusView.state}
      title={statusView.title}
    >
      <span
        className={`status-indicator ${statusView.dotClass}`}
        id="status-indicator"
        role="status"
        aria-live="polite"
        aria-label={statusView.fullText}
        title={statusView.title}
        data-state={statusView.state}
      />
      <button
        type="button"
        id="btn-refresh"
        className={refreshBusy ? 'titlebar-refresh is-spinning' : 'titlebar-refresh'}
        title={refreshBusy ? '正在刷新当前页数据…' : '刷新当前页数据'}
        aria-label="刷新当前页数据"
        disabled={refreshBusy}
        aria-busy={refreshBusy}
        onClick={onRefresh}
      >
        <RefreshIcon />
      </button>
    </div>
  );
}
