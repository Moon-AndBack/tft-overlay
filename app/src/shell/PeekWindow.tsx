/**
 * 独立 15px 贴顶指示条窗口内容（由主窗口入口按 `?peek=1` 分流渲染，不挂载 ShellProvider/设置/数据库）。
 * 整条是展开命中区：鼠标移入、点击与键盘 Enter/Space 均触发展开；
 * 展开时先加 `is-leaving` 播放上滑淡出（PEEK_EXIT_DURATION_MS，需与 shell.css 的 peek-slide-out 一致），
 * 随后调用 expandFromPeek()；成功与否由 Rust 侧切换窗口可见性，此处只做防重入（busy）与
 * 失败 console.warn；无论成功/失败都在 finally 复位 `is-leaving` 与 busy（隐藏复用同一 WebView，
 * 不复位会在第二次显示时残留 opacity:0 / pointer-events:none）。
 * 同时监听 visibilitychange：窗口每次隐藏/重新显示时清掉未触发的计时器并复位 leaving/busy，
 * 保证 DOM 类名干净、整条可再次点击。
 * 挂载入场动画 peek-slide-in 由 shell.css 定义（prefers-reduced-motion 走全局降级规则）。
 * 布局：下箭头是纯装饰，由 CSS 绝对定位在整条的水平中点，不受左侧品牌文字宽度影响。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { expandFromPeek } from '../api';

/** 展开前上滑淡出时长（毫秒），与 CSS `peek-slide-out` 时长保持一致。 */
export const PEEK_EXIT_DURATION_MS = 90;

/** 入口分流判定：location.search 含 `peek` 参数（如 `?peek=1`）即渲染指示条窗口。 */
export function isPeekQuery(search: string): boolean {
  try {
    return new URLSearchParams(search).has('peek');
  } catch {
    return false;
  }
}

export function PeekWindow() {
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [leaving, setLeaving] = useState(false);

  /** 清理未触发的退出计时器并复位 leaving/busy；卸载后不更新 React 状态。 */
  const resetInteraction = useCallback((): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    busyRef.current = false;
    if (mountedRef.current) setLeaving(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const handleVisibilityChange = (): void => {
      resetInteraction();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      mountedRef.current = false;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      busyRef.current = false;
    };
  }, [resetInteraction]);

  const expand = useCallback((): void => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLeaving(true);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void expandFromPeek()
        .catch((err: unknown) => {
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[TFT] 展开窗口失败', err);
          }
        })
        .finally(() => {
          resetInteraction();
        });
    }, PEEK_EXIT_DURATION_MS);
  }, [resetInteraction]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      expand();
    }
  }

  return (
    <header
      className={leaving ? 'peek-window is-leaving' : 'peek-window'}
      data-tauri-drag-region=""
      role="button"
      tabIndex={0}
      title="展开窗口"
      aria-label="展开窗口"
      onClick={expand}
      onMouseEnter={expand}
      onKeyDown={handleKeyDown}
    >
      <div className="titlebar-brand peek-brand" data-tauri-drag-region="">
        <span className="titlebar-title" data-tauri-drag-region="">
          TFT 助手
        </span>
      </div>
      <svg
        aria-hidden="true"
        focusable="false"
        data-peek-chevron=""
        data-tauri-drag-region=""
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 4.5l3 3 3-3" />
      </svg>
    </header>
  );
}
