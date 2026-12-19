import { BrandMarkIcon } from '../components/ui/icons';
import type { StatusView } from '../lib/statusModel';
import { NavTabs } from './NavTabs';
import { SettingsMenu } from './SettingsMenu';
import { StatusCluster } from './StatusCluster';
import { WindowButtons } from './WindowButtons';
import type { PageId } from './nav';

export interface TitleBarProps {
  activePage: PageId;
  statusView: StatusView;
  refreshBusy: boolean;
  pinned: boolean;
  collapsed: boolean;
  pinBusy?: boolean;
  autoCollapseEnabled: boolean;
  onAutoCollapseChange: (enabled: boolean) => void;
  /** 打开设置前的准备（手动折叠状态先展开窗口）；透传给 SettingsMenu。 */
  onBeforeOpenSettings?: () => Promise<boolean>;
  onSelectPage: (id: PageId) => void;
  onRefresh: () => void;
  onTogglePin: () => void;
  onToggleCollapse: () => void;
  onClose: () => void;
}

/**
 * 应用标题栏（纯表现 + 回调 props）。
 * data-tauri-drag-region 只放在 header、titlebar-brand、brand-mark、titlebar-title 上（与旧 index.html 一致），
 * 导航 / 状态 / 窗口按钮均不带，避免按钮区域被当作拖拽区。
 */
export function TitleBar({
  activePage,
  statusView,
  refreshBusy,
  pinned,
  collapsed,
  pinBusy = false,
  autoCollapseEnabled,
  onAutoCollapseChange,
  onBeforeOpenSettings,
  onSelectPage,
  onRefresh,
  onTogglePin,
  onToggleCollapse,
  onClose,
}: TitleBarProps) {
  return (
    <header className="titlebar" data-tauri-drag-region="">
      <div className="titlebar-brand" data-tauri-drag-region="">
        <span className="brand-mark" data-tauri-drag-region="" aria-hidden="true">
          <BrandMarkIcon />
        </span>
        <span className="titlebar-title" data-tauri-drag-region="">
          TFT 助手
        </span>
      </div>
      <NavTabs activePage={activePage} onSelect={onSelectPage} />
      <StatusCluster statusView={statusView} refreshBusy={refreshBusy} onRefresh={onRefresh} />
      <SettingsMenu
        autoCollapseEnabled={autoCollapseEnabled}
        onAutoCollapseChange={onAutoCollapseChange}
        onBeforeOpen={onBeforeOpenSettings}
      />
      <WindowButtons
        pinned={pinned}
        collapsed={collapsed}
        pinBusy={pinBusy}
        onTogglePin={onTogglePin}
        onToggleCollapse={onToggleCollapse}
        onClose={onClose}
      />
    </header>
  );
}
