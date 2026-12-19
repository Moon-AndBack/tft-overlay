/**
 * 标题栏设置入口（齿轮按钮 + 设置弹层）。
 * - 弹层经 createPortal 挂到 body，固定定位在触发按钮下方（右对齐、视口内 clamp）。
 * - 手动折叠状态下打开前先展开窗口（onBeforeOpen 复用 useWindowChrome.expandIfCollapsed），
 *   等窗口尺寸恢复后才显示弹层；展开失败不打开（展开本身已 toast），仅 console.warn，不崩溃。
 * - 交互对齐现有下拉弹层：点击外部 / 窗口 resize 关闭；Escape 关闭并把焦点还给触发按钮。
 * - 打开时焦点移到首个开关；含「贴顶自动收起」（状态由 useWindowChrome 持有并持久化）与
 *   「启用托盘图标」（key "trayEnabled"，默认 true）两项。
 * - 托盘开关：挂载时读取 settings 并下发 setTrayEnabled 同步 Rust（非 Tauri 或读取失败保持
 *   默认 true，不打扰用户）；切换时乐观更新、写回 settings 并立即调用 setTrayEnabled，
 *   失败仅 console.warn。迟到的读取结果不覆盖用户切换。
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isTauriRuntime, setTrayEnabled, settingsGet, settingsSet } from '../api';
import { CloseIcon, SettingsIcon } from '../components/ui/icons';

export interface SettingsMenuProps {
  autoCollapseEnabled: boolean;
  onAutoCollapseChange: (enabled: boolean) => void;
  /** 打开弹层前调用（手动折叠状态下先展开窗口）；返回 true 才打开。未提供时直接打开。 */
  onBeforeOpen?: () => Promise<boolean>;
}

interface PopoverPosition {
  left: number;
  top: number;
}

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 6;
const POPOVER_WIDTH = 280;
/** SQLite settings 表中「启用托盘图标」开关的 key（值为 "true"/"false"，缺省 true）。 */
export const TRAY_ENABLED_SETTING_KEY = 'trayEnabled';

function warn(message: string, err: unknown): void {
  if (typeof console !== 'undefined' && console.warn) console.warn(message, err);
}

export function SettingsMenu({
  autoCollapseEnabled,
  onAutoCollapseChange,
  onBeforeOpen,
}: SettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const switchRef = useRef<HTMLButtonElement>(null);
  /** 展开窗口期间为 true：忽略重复点击，避免并发展开或重复打开。 */
  const openingRef = useRef(false);
  const mountedRef = useRef(true);
  const panelId = useId();
  const autoCollapseLabelId = useId();
  const autoCollapseDescId = useId();
  const trayLabelId = useId();
  const trayDescId = useId();
  const [trayEnabled, setTrayEnabledState] = useState(true);
  const trayEnabledRef = useRef(true);
  /** 用户是否已手动切换过托盘开关：防止迟到的 settings_get 结果覆盖用户操作。 */
  const trayTouchedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 启动同步：读取持久化的「启用托盘图标」并下发给 Rust（非 Tauri 环境跳过，保持默认启用）。
  useEffect(() => {
    if (!isTauriRuntime()) return undefined;
    let cancelled = false;
    void (async () => {
      let enabled = true;
      try {
        const value = await settingsGet(TRAY_ENABLED_SETTING_KEY);
        if (value === 'false') enabled = false;
        else if (value === 'true') enabled = true;
      } catch {
        enabled = true;
      }
      if (cancelled || !mountedRef.current || trayTouchedRef.current) return;
      trayEnabledRef.current = enabled;
      setTrayEnabledState(enabled);
      try {
        await setTrayEnabled(enabled);
      } catch (err) {
        warn('[TFT] 应用托盘图标设置失败', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTrayToggle = useCallback((): void => {
    const next = !trayEnabledRef.current;
    trayTouchedRef.current = true;
    trayEnabledRef.current = next;
    setTrayEnabledState(next);
    void settingsSet(TRAY_ENABLED_SETTING_KEY, next ? 'true' : 'false').catch((err: unknown) => {
      warn('[TFT] 保存托盘图标设置失败', err);
    });
    void setTrayEnabled(next).catch((err: unknown) => {
      warn('[TFT] 切换托盘图标失败', err);
    });
  }, []);

  const close = useCallback((restoreFocus: boolean): void => {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const handleTriggerClick = useCallback((): void => {
    if (open) {
      close(true);
      return;
    }
    if (openingRef.current) return;
    if (!onBeforeOpen) {
      setOpen(true);
      return;
    }
    // 手动折叠状态下先展开窗口，等尺寸恢复后再显示弹层：展开失败保持折叠、不打开。
    openingRef.current = true;
    void onBeforeOpen()
      .catch((err: unknown) => {
        console.warn('[TFT] 打开设置前展开窗口失败', err);
        return false;
      })
      .then((expanded) => {
        if (mountedRef.current && expanded) setOpen(true);
      })
      .finally(() => {
        openingRef.current = false;
      });
  }, [close, onBeforeOpen, open]);

  // 弹层定位：触发按钮下方、右对齐；超出视口时 clamp 回可视区。
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = popoverRef.current?.offsetWidth ?? POPOVER_WIDTH;
    const height = popoverRef.current?.offsetHeight ?? 0;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN);
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.right - width), maxLeft);
    let top = rect.bottom + TRIGGER_GAP;
    if (height && top + height > viewportHeight - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, viewportHeight - height - VIEWPORT_MARGIN);
    }
    setPosition({ left, top });
  }, [open]);

  // 打开后把焦点移到首个可交互项（开关），便于键盘直接操作。
  useEffect(() => {
    if (open) switchRef.current?.focus();
  }, [open]);

  // 点击外部 / Escape / 窗口 resize 关闭。
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      close(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(true);
    };
    const onResize = (): void => close(false);
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [close, open]);

  return (
    <div className="settings-menu">
      <button
        ref={triggerRef}
        type="button"
        id="btn-settings"
        className={open ? 'titlebar-btn settings-btn is-active' : 'titlebar-btn settings-btn'}
        title="设置"
        aria-label="设置"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={handleTriggerClick}
      >
        <SettingsIcon />
      </button>
      {open
        ? createPortal(
            <div
              ref={popoverRef}
              id={panelId}
              className="settings-popover"
              role="dialog"
              aria-label="设置"
              style={position ?? undefined}
            >
              <div className="settings-head">
                <span className="settings-title">设置</span>
                <button
                  type="button"
                  className="settings-close"
                  title="关闭设置"
                  aria-label="关闭设置"
                  onClick={() => close(true)}
                >
                  <CloseIcon size={12} />
                </button>
              </div>
              <div className="settings-body">
                <div className="settings-row">
                  <div className="settings-row-text">
                    <span className="settings-row-title" id={autoCollapseLabelId}>
                      贴顶自动收起
                    </span>
                    <span className="settings-row-desc" id={autoCollapseDescId}>
                      窗口贴住屏幕顶部时，鼠标移出后自动收成 20px 指示条。
                    </span>
                  </div>
                  <button
                    ref={switchRef}
                    type="button"
                    role="switch"
                    aria-checked={autoCollapseEnabled}
                    aria-labelledby={autoCollapseLabelId}
                    aria-describedby={autoCollapseDescId}
                    className={
                      autoCollapseEnabled ? 'settings-switch is-on' : 'settings-switch'
                    }
                    title={
                      autoCollapseEnabled ? '贴顶自动收起：已开启' : '贴顶自动收起：已关闭'
                    }
                    onClick={() => onAutoCollapseChange(!autoCollapseEnabled)}
                  >
                    <span className="settings-switch-thumb" aria-hidden="true" />
                  </button>
                </div>
                <div className="settings-row">
                  <div className="settings-row-text">
                    <span className="settings-row-title" id={trayLabelId}>
                      启用托盘图标
                    </span>
                    <span className="settings-row-desc" id={trayDescId}>
                      在系统托盘显示图标，关闭窗口时最小化到托盘。
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={trayEnabled}
                    aria-labelledby={trayLabelId}
                    aria-describedby={trayDescId}
                    className={trayEnabled ? 'settings-switch is-on' : 'settings-switch'}
                    title={trayEnabled ? '启用托盘图标：已开启' : '启用托盘图标：已关闭'}
                    onClick={handleTrayToggle}
                  >
                    <span className="settings-switch-thumb" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
