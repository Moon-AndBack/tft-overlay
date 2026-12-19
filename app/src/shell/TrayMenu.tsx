/**
 * 自绘托盘右键菜单窗口内容（由主入口按 `?tray-menu=1` 分流渲染，不挂载 ShellProvider/设置/数据库）。
 * 两行菜单项：「显示主界面」「退出」；动作与隐藏均由 Rust 自定义命令完成（tray_show_main /
 * tray_quit / tray_menu_hide），前端不直接使用 window API。
 * 键盘：打开自动聚焦首项，Up/Down 循环移动焦点，Enter/Space 触发按钮原生点击，Esc 隐藏；
 * 点击菜单外（WebView 失焦）自动隐藏。动作/隐藏失败仅 console.warn，不崩溃。
 */
import { useCallback, useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { trayMenuHide, trayQuit, trayShowMain } from '../api';

/** 入口分流判定：location.search 含 `tray-menu` 参数（如 `?tray-menu=1`）即渲染托盘菜单窗口。 */
export function isTrayMenuQuery(search: string): boolean {
  try {
    return new URLSearchParams(search).has('tray-menu');
  } catch {
    return false;
  }
}

function logFailure(action: string, err: unknown): void {
  if (typeof console !== 'undefined' && console.warn) {
    console.warn(`[TFT] ${action}失败`, err);
  }
}

export function TrayMenu() {
  const busyRef = useRef(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const run = useCallback((action: () => Promise<void>, actionLabel: string): void => {
    if (busyRef.current) return;
    busyRef.current = true;
    void action()
      .catch((err: unknown) => logFailure(actionLabel, err))
      .finally(() => {
        busyRef.current = false;
      });
  }, []);

  const hide = useCallback((): void => {
    if (busyRef.current) return;
    busyRef.current = true;
    void trayMenuHide()
      .catch((err: unknown) => logFailure('隐藏托盘菜单', err))
      .finally(() => {
        busyRef.current = false;
      });
  }, []);

  useEffect(() => {
    const focusFirstItem = (): void => {
      const menu = menuRef.current;
      if (!menu) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && menu.contains(active)) return;
      menu.querySelector<HTMLButtonElement>('.tray-menu-item')?.focus();
    };
    focusFirstItem();
    const onFocus = (): void => focusFirstItem();
    const onBlur = (): void => hide();
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, [hide]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      hide();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('.tray-menu-item'),
    );
    if (items.length === 0) return;
    const current = items.findIndex((item) => item === document.activeElement);
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const next = (current + delta + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div
      ref={menuRef}
      className="tray-menu"
      role="menu"
      aria-label="托盘菜单"
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        role="menuitem"
        className="tray-menu-item"
        onClick={() => run(trayShowMain, '显示主界面')}
      >
        显示主界面
      </button>
      <button
        type="button"
        role="menuitem"
        className="tray-menu-item tray-menu-item-danger"
        onClick={() => run(trayQuit, '退出应用')}
      >
        退出
      </button>
    </div>
  );
}
