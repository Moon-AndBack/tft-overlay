/**
 * 标题栏窗口控制 hook（pin / collapse / close；最小化功能已移除，保留 Alt+Tab 隐藏）：
 * - pinned 初始 true，挂载时异步以 isAlwaysOnTopWindow() 校准（失败沿用）
 * - togglePin：重读置顶状态 → 取反 → setAlwaysOnTopWindow；失败 toast「切换置顶失败：…」
 * - toggleCollapse：手动收起/展开，折叠高度 44px（COLLAPSE_TITLE_HEIGHT）：
 *   收起先记录逻辑尺寸（innerLogicalSize 失败回退 innerWidth/innerHeight 或 490×760），
 *   setMinSize(490,44) → setSize(w,44)，失败回滚 setMinSize(490,560) 并 toast「收起窗口失败：…」；
 *   展开 setSize(savedW,savedH) → setMinSize(490,560)（失败仅 warn）
 * - 贴顶自动收起（peek）：窗口顶边贴住所在显示器工作区顶部时，鼠标移出窗口
 *   （或窗口失焦后残留焦点失效）→ 主窗口经 rAF 上滑到工作区顶部之上（160ms ease-out，高度取 outerSize）
 *   → 调用 enterPeek() 显示独立 15px 指示条窗口并隐藏主窗口；enterPeek 失败则滑回顶部。
 *   未贴顶、开关关闭、已在手动折叠态、指针在窗内、输入中、窗口已最小化/页面隐藏或动画/忙碌时不触发；
 *   动画期间 animatingRef 阻断重入；主窗口不修改本地折叠状态/body class，失败仅 console.warn。
 * - 从指示条展开：挂载时订阅 Rust 事件 `peek-expanded`，收到后读 outerPosition（Rust 已把主窗口移到
 *   工作区顶部之上）→ rAF 下滑回工作区顶部（180ms ease-out）；卸载时取消订阅。
 *   贴顶判定见 topSnap.ts（outerPosition + currentMonitor 工作区，纯前端）。
 * - autoCollapseEnabled 默认 true：挂载时经 settings_get 读取（key "autoCollapseEnabled"，
 *   值 "true"/"false"），读取失败或非 Tauri 环境沿用默认 true；用户切换时经 settings_set 写回，
 *   写入失败仅 warn（内存状态保留）。
 * - expandIfCollapsed：未手动折叠直接 true；折叠则执行展开并返回是否成功
 * - 无 Tauri：toast「需在 Tauri 应用中运行」；缺 resize 方法：toast「当前环境不支持调整窗口大小」
 * - 同步 body class：is-collapsed（手动折叠），卸载移除
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  closeWindow,
  currentMonitorWorkArea,
  enterPeek,
  getWindow,
  innerLogicalSize,
  isAlwaysOnTopWindow,
  onPeekExpanded,
  setAlwaysOnTopWindow,
  setMinSizeLogical,
  setSizeLogical,
  settingsGet,
  settingsSet,
  windowIsMinimized,
  windowOuterPosition,
  windowOuterSize,
} from '../api';
import { errorMessage } from '../api/errors';
import { useToast } from '../state/toast/ToastProvider';
import { isEditableTarget, isTopEdgeSnapped } from './topSnap';
import { slideWindowY } from './windowSlideTween';

export const WINDOW_MIN_WIDTH = 490;
export const WINDOW_MIN_HEIGHT = 560;
export const COLLAPSE_TITLE_HEIGHT = 44;
export const DEFAULT_SIZE = { width: 490, height: 760 } as const;
/** SQLite settings 表中「贴顶自动收起」开关的 key（值为 "true"/"false"）。 */
export const AUTO_COLLAPSE_SETTING_KEY = 'autoCollapseEnabled';
/** 贴顶收起：主窗口上滑到工作区顶部之上的时长（毫秒）。 */
export const PEEK_COLLAPSE_DURATION_MS = 160;
/** 从指示条展开：主窗口下滑回工作区顶部的时长（毫秒）。 */
export const PEEK_EXPAND_DURATION_MS = 180;

/** none=展开；title=手动收起为 44px 标题栏。 */
type CollapseMode = 'none' | 'title';

export interface WindowChromeState {
  pinned: boolean;
  collapsed: boolean;
  pinBusy: boolean;
  autoCollapseEnabled: boolean;
  togglePin: () => Promise<void>;
  toggleCollapse: () => Promise<void>;
  toggleAutoCollapse: () => void;
  setAutoCollapseEnabled: (enabled: boolean) => void;
  expandIfCollapsed: () => Promise<boolean>;
  close: () => Promise<void>;
}

function setBodyCollapseMode(mode: CollapseMode): void {
  if (typeof document === 'undefined' || !document.body) return;
  document.body.classList.toggle('is-collapsed', mode !== 'none');
}

function warn(message: string, err: unknown): void {
  if (typeof console !== 'undefined' && console.warn) console.warn(message, err);
}

/** 页面是否已隐藏（例如窗口最小化）：隐藏时不自动收起。 */
function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/** 焦点是否位于可编辑元素（输入中）：输入中不自动收起，避免打断用户输入。 */
function hasEditableFocus(): boolean {
  if (typeof document === 'undefined') return false;
  // 窗口失焦（用户已切到其他应用）时，输入框里残留的焦点不算「输入中」：
  // 否则鼠标移出后将永远不再收起，只能靠点击窗口内其他元素转移焦点恢复。
  if (typeof document.hasFocus === 'function' && !document.hasFocus()) return false;
  return isEditableTarget(document.activeElement);
}

export function useWindowChrome(): WindowChromeState {
  const toast = useToast();
  const [pinned, setPinnedState] = useState(true);
  const [collapseMode, setCollapseModeState] = useState<CollapseMode>('none');
  const [pinBusy, setPinBusy] = useState(false);
  const [autoCollapseEnabled, setAutoCollapseEnabledState] = useState(true);

  const pinnedRef = useRef(true);
  const collapseModeRef = useRef<CollapseMode>('none');
  const pinBusyRef = useRef(false);
  const collapseBusyRef = useRef(false);
  /** 贴顶收起/展开动画（含 enterPeek 调用）期间的防重入锁（与手动折叠锁分开）。 */
  const animatingRef = useRef(false);
  const expandedSizeRef = useRef<{ width: number; height: number }>({
    width: DEFAULT_SIZE.width,
    height: DEFAULT_SIZE.height,
  });
  const mountedRef = useRef(true);
  /** 光标是否在窗口内（documentElement 的 enter/leave/move 维护）。 */
  const pointerInsideRef = useRef(true);
  const autoCollapseEnabledRef = useRef(true);
  /** 用户是否已手动切换过开关：防止迟到的 settings_get 结果覆盖用户操作。 */
  const autoCollapseTouchedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    setBodyCollapseMode(collapseModeRef.current);
    let cancelled = false;
    void Promise.resolve()
      .then(() => isAlwaysOnTopWindow())
      .then((value) => {
        if (cancelled || !mountedRef.current) return;
        if (typeof value === 'boolean' && value !== pinnedRef.current) {
          pinnedRef.current = value;
          setPinnedState(value);
        }
      })
      .catch(() => {
        /* 读取置顶状态失败：沿用本地默认（置顶） */
      });
    return () => {
      cancelled = true;
      mountedRef.current = false;
      setBodyCollapseMode('none');
    };
  }, []);

  // 启动时读取持久化的「贴顶自动收起」开关：失败（含非 Tauri 环境）沿用默认 true，不打扰用户。
  useEffect(() => {
    let cancelled = false;
    void settingsGet(AUTO_COLLAPSE_SETTING_KEY)
      .then((value) => {
        if (cancelled || !mountedRef.current || autoCollapseTouchedRef.current) return;
        if (value !== 'true' && value !== 'false') return;
        const enabled = value === 'true';
        autoCollapseEnabledRef.current = enabled;
        setAutoCollapseEnabledState(enabled);
      })
      .catch(() => {
        /* 读取失败：沿用默认 true */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyCollapseMode = useCallback((mode: CollapseMode): void => {
    collapseModeRef.current = mode;
    if (!mountedRef.current) return;
    setBodyCollapseMode(mode);
    setCollapseModeState(mode);
  }, []);

  /** 当前窗口逻辑尺寸；IPC 失败回退 window.innerWidth/innerHeight，再回退默认 490×760。 */
  const readCurrentSize = useCallback(async (): Promise<{ width: number; height: number }> => {
    let width = 0;
    let height = 0;
    const size = await innerLogicalSize();
    if (size && size.width > 0 && size.height > 0) {
      width = Math.round(size.width);
      height = Math.round(size.height);
    }
    if (!(width > 0 && height > 0)) {
      const iw = typeof window !== 'undefined' ? Math.round(window.innerWidth || 0) : 0;
      const ih = typeof window !== 'undefined' ? Math.round(window.innerHeight || 0) : 0;
      width = iw > 0 ? iw : DEFAULT_SIZE.width;
      height = ih > 0 ? ih : DEFAULT_SIZE.height;
    }
    return { width, height };
  }, []);

  const expandInternal = useCallback(async (): Promise<boolean> => {
    if (collapseBusyRef.current) return false;
    const mode = collapseModeRef.current;
    if (mode === 'none') return true;
    const win = getWindow();
    if (!win) {
      toast('需在 Tauri 应用中运行', 'warn', 2600);
      return false;
    }
    if (typeof win.setSize !== 'function' || typeof win.setMinSize !== 'function') {
      toast('当前环境不支持调整窗口大小', 'warn', 3000);
      return false;
    }
    collapseBusyRef.current = true;
    const saved = expandedSizeRef.current;
    try {
      await setSizeLogical(saved.width, saved.height);
      try {
        await setMinSizeLogical(WINDOW_MIN_WIDTH, WINDOW_MIN_HEIGHT);
      } catch (err) {
        warn('[TFT] 恢复最小尺寸失败', err);
      }
      applyCollapseMode('none');
      return true;
    } catch (err) {
      if (mountedRef.current) toast('展开窗口失败：' + errorMessage(err), 'error', 3000);
      return false;
    } finally {
      collapseBusyRef.current = false;
    }
  }, [applyCollapseMode, toast]);

  /**
   * 贴顶自动收起：主窗口从工作区顶部上滑到顶部之上（top − H）→ enterPeek；
   * enterPeek 失败（或异常）则把窗口滑回工作区顶部。失败仅 console.warn，不改本地折叠状态。
   */
  const runAutoCollapse = useCallback(
    async (position: { x: number; y: number }, workAreaTop: number): Promise<void> => {
      animatingRef.current = true;
      try {
        const top = Math.round(workAreaTop);
        const x = Math.round(position.x);
        const size = await windowOuterSize();
        const height = size ? Math.round(size.height) : 0;
        if (height > 0) await slideWindowY(top, top - height, PEEK_COLLAPSE_DURATION_MS, { x });
        try {
          await enterPeek();
        } catch (err) {
          warn('[TFT] 贴顶自动收起失败', err);
          if (height > 0) {
            const current = await windowOuterPosition();
            await slideWindowY(current ? current.y : top - height, top, PEEK_COLLAPSE_DURATION_MS, {
              x,
            });
          }
        }
      } finally {
        animatingRef.current = false;
      }
    },
    [],
  );

  const maybeAutoCollapse = useCallback(async (): Promise<void> => {
    const isBlocked = (): boolean => {
      if (!mountedRef.current || !autoCollapseEnabledRef.current) return true;
      if (collapseModeRef.current !== 'none' || collapseBusyRef.current || animatingRef.current) {
        return true;
      }
      if (pointerInsideRef.current) return true;
      if (hasEditableFocus()) return true;
      return isDocumentHidden();
    };
    if (isBlocked()) return;
    // 最小化后 outerPosition 仍返回恢复位置，贴顶判定可能为真：已最小化时不得进入 peek。
    if ((await windowIsMinimized()) === true) return;
    if (isBlocked()) return;
    const queried = await Promise.all([windowOuterPosition(), currentMonitorWorkArea()]).catch(
      () => null,
    );
    if (!queried) return;
    const [position, workArea] = queried;
    if (!position || !workArea || !isTopEdgeSnapped(position.y, workArea.y)) return;
    // 异步查询期间状态可能已变化：重新确认（含再次确认未最小化）后再收起。
    if (isBlocked()) return;
    if ((await windowIsMinimized()) === true) return;
    if (isBlocked()) return;
    await runAutoCollapse(position, workArea.y);
  }, [runAutoCollapse]);

  /** 收到 `peek-expanded`：主窗口从顶部之上（top − H）下滑回工作区顶部。 */
  const slideBackFromPeek = useCallback(async (): Promise<void> => {
    if (!mountedRef.current) return;
    if (collapseModeRef.current !== 'none' || collapseBusyRef.current || animatingRef.current) return;
    animatingRef.current = true;
    try {
      const queried = await Promise.all([windowOuterPosition(), currentMonitorWorkArea()]).catch(
        () => null,
      );
      if (!queried) return;
      const [position, workArea] = queried;
      if (!position || !workArea) return;
      const top = Math.round(workArea.y);
      const curY = Math.round(position.y);
      if (curY === top) return;
      await slideWindowY(curY, top, PEEK_EXPAND_DURATION_MS, { x: Math.round(position.x) });
    } finally {
      animatingRef.current = false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    void onPeekExpanded(() => {
      void slideBackFromPeek();
    })
      .then((off) => {
        if (cancelled) off();
        else unlisten = off;
      })
      .catch(() => {
        /* 监听注册失败：不启用展开动画 */
      });
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, [slideBackFromPeek]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const onEnter = (): void => {
      pointerInsideRef.current = true;
    };
    // 收起/展开期间光标位置可能变化但未再发 enter：移动即视为在窗口内。
    const onMove = (): void => {
      pointerInsideRef.current = true;
    };
    const onLeave = (event: MouseEvent): void => {
      pointerInsideRef.current = false;
      if (event.buttons !== 0) return; // 拖动中不算移出
      void maybeAutoCollapse();
    };
    // 窗口失焦后通常不会再收到 mouseleave：重新评估一次，
    // 让「输入框残留焦点」等被失焦解除的条件及时生效。
    const onWindowBlur = (): void => {
      void maybeAutoCollapse();
    };
    root.addEventListener('mouseenter', onEnter);
    root.addEventListener('mousemove', onMove);
    root.addEventListener('mouseleave', onLeave);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      root.removeEventListener('mouseenter', onEnter);
      root.removeEventListener('mousemove', onMove);
      root.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [maybeAutoCollapse]);

  const setAutoCollapseEnabled = useCallback((enabled: boolean): void => {
    autoCollapseTouchedRef.current = true;
    autoCollapseEnabledRef.current = enabled;
    setAutoCollapseEnabledState(enabled);
    void settingsSet(AUTO_COLLAPSE_SETTING_KEY, enabled ? 'true' : 'false').catch(
      (err: unknown) => {
        warn('[TFT] 保存设置失败', err);
      },
    );
  }, []);

  const toggleAutoCollapse = useCallback((): void => {
    setAutoCollapseEnabled(!autoCollapseEnabledRef.current);
  }, [setAutoCollapseEnabled]);

  const togglePin = useCallback(async (): Promise<void> => {
    if (pinBusyRef.current) return;
    const win = getWindow();
    if (!win) {
      toast('需在 Tauri 应用中运行', 'warn', 2600);
      return;
    }
    pinBusyRef.current = true;
    if (mountedRef.current) setPinBusy(true);
    try {
      let current = pinnedRef.current;
      try {
        const value = await isAlwaysOnTopWindow();
        if (typeof value === 'boolean') current = value;
      } catch {
        /* 读取失败沿用本地状态 */
      }
      const next = !current;
      await setAlwaysOnTopWindow(next);
      if (!mountedRef.current) return;
      pinnedRef.current = next;
      setPinnedState(next);
    } catch (err) {
      if (mountedRef.current) toast('切换置顶失败：' + errorMessage(err), 'error', 3000);
    } finally {
      pinBusyRef.current = false;
      if (mountedRef.current) setPinBusy(false);
    }
  }, [toast]);

  const toggleCollapse = useCallback(async (): Promise<void> => {
    if (collapseBusyRef.current) return;
    if (collapseModeRef.current !== 'none') {
      await expandInternal();
      return;
    }
    const win = getWindow();
    if (!win) {
      toast('需在 Tauri 应用中运行', 'warn', 2600);
      return;
    }
    if (typeof win.setSize !== 'function' || typeof win.setMinSize !== 'function') {
      toast('当前环境不支持调整窗口大小', 'warn', 3000);
      return;
    }
    collapseBusyRef.current = true;
    try {
      const { width, height } = await readCurrentSize();
      expandedSizeRef.current = { width, height };
      await setMinSizeLogical(WINDOW_MIN_WIDTH, COLLAPSE_TITLE_HEIGHT);
      try {
        await setSizeLogical(width, COLLAPSE_TITLE_HEIGHT);
      } catch (err) {
        try {
          await setMinSizeLogical(WINDOW_MIN_WIDTH, WINDOW_MIN_HEIGHT);
        } catch {
          /* 回滚失败忽略 */
        }
        throw err;
      }
      applyCollapseMode('title');
    } catch (err) {
      if (mountedRef.current) toast('收起窗口失败：' + errorMessage(err), 'error', 3000);
    } finally {
      collapseBusyRef.current = false;
    }
  }, [applyCollapseMode, expandInternal, readCurrentSize, toast]);

  const expandIfCollapsed = useCallback((): Promise<boolean> => {
    if (collapseModeRef.current === 'none') return Promise.resolve(true);
    return expandInternal();
  }, [expandInternal]);

  const close = useCallback(async (): Promise<void> => {
    const win = getWindow();
    if (!win) {
      toast('需在 Tauri 应用中运行', 'warn', 2600);
      return;
    }
    try {
      await closeWindow();
    } catch (err) {
      if (mountedRef.current) toast('关闭窗口失败：' + errorMessage(err), 'error', 3000);
    }
  }, [toast]);

  return {
    pinned,
    collapsed: collapseMode !== 'none',
    pinBusy,
    autoCollapseEnabled,
    togglePin,
    toggleCollapse,
    toggleAutoCollapse,
    setAutoCollapseEnabled,
    expandIfCollapsed,
    close,
  };
}
