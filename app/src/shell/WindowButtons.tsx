import { CloseIcon, CollapseIcon, PinIcon } from '../components/ui/icons';

export interface WindowButtonsProps {
  pinned: boolean;
  collapsed: boolean;
  pinBusy?: boolean;
  onTogglePin: () => void;
  onToggleCollapse: () => void;
  onClose: () => void;
}

/**
 * 标题栏右侧窗口按钮：置顶 → 收起为标题栏 → 关闭（已移除最小化按钮）。
 * 收起图标的旋转由 body.is-collapsed 的 CSS 规则驱动（不在此处添加状态类）。
 * pinBusy 为 true 时禁用置顶按钮防止重入。
 */
export function WindowButtons({
  pinned,
  collapsed,
  pinBusy = false,
  onTogglePin,
  onToggleCollapse,
  onClose,
}: WindowButtonsProps) {
  const collapseLabel = collapsed ? '展开窗口' : '收起为标题栏';
  return (
    <div className="titlebar-actions">
      <button
        type="button"
        id="btn-pin"
        className={pinned ? 'titlebar-btn pin-btn is-active' : 'titlebar-btn pin-btn'}
        aria-pressed={pinned}
        title={pinned ? '窗口置顶：已开启（点击取消置顶）' : '窗口置顶：已关闭（点击开启置顶）'}
        disabled={pinBusy}
        onClick={onTogglePin}
      >
        <PinIcon />
        <span className="pin-label">{pinned ? '已置顶' : '未置顶'}</span>
      </button>
      <button
        type="button"
        id="btn-collapse"
        className="titlebar-btn collapse-btn"
        title={collapseLabel}
        aria-label={collapseLabel}
        aria-expanded={!collapsed}
        onClick={onToggleCollapse}
      >
        <CollapseIcon />
      </button>
      <button
        type="button"
        id="btn-close"
        className="titlebar-btn close-btn"
        title="关闭"
        aria-label="关闭"
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
