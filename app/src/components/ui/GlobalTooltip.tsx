/**
 * 全局自绘 Tooltip 层：
 * - document 事件委托接管全站带 title / data-tooltip 的元素：悬停/聚焦时把非空 title 吸收到 data-tooltip
 *   并移除 title（抑制系统原生气泡）；悬停延迟 200ms 显示，focusin 立即显示；
 *   移出 / scroll(capture) / resize / pointerdown / Escape 立即隐藏。
 * - 浮层经 createPortal 挂到 document.body：position: fixed、role="tooltip"、纯文本 + CSS pre-line 保留换行。
 * - 定位由 lib/tooltip.computeTooltipPosition 计算：锚点下方居中、底部溢出翻到上方、左右 8px 边距 clamp。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computeTooltipPosition } from '../../lib/tooltip';
import type { TooltipAnchor } from '../../lib/tooltip';

export const TOOLTIP_HOVER_DELAY_MS = 200;
const POINTER_FOCUS_GUARD_MS = 300;

interface TipState {
  text: string;
  visible: boolean;
  anchor: TooltipAnchor | null;
  left: number;
  top: number;
}

const INITIAL_TIP: TipState = { text: '', visible: false, anchor: null, left: 0, top: 0 };

/** 找到事件目标对应的 tooltip 触发元素；排除浮层自身与 SVG/HTML <title> 元素。 */
function resolveTrigger(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('.app-tooltip')) return null;
  if (target.closest('title')) return null;
  const trigger = target.closest('[title], [data-tooltip]');
  if (!trigger) return null;
  if (trigger.classList.contains('app-tooltip')) return null;
  if (trigger.tagName.toLowerCase() === 'title') return null;
  return trigger;
}

/** 吸收非空 title 到 data-tooltip 并移除 title；返回最终提示文本（'' 表示不显示）。 */
function absorbTitle(el: Element): string {
  const rawTitle = el.getAttribute('title');
  if (rawTitle !== null && rawTitle.trim() !== '') {
    el.setAttribute('data-tooltip', rawTitle);
    el.removeAttribute('title');
  }
  return el.getAttribute('data-tooltip') ?? '';
}

export function GlobalTooltip() {
  const [tip, setTip] = useState<TipState>(INITIAL_TIP);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeElRef = useRef<Element | null>(null);
  const visibleElRef = useRef<Element | null>(null);
  const pendingTextRef = useRef('');
  const shownTextRef = useRef('');
  const lastPointerDownAtRef = useRef<number>(-Infinity);

  const clearTimer = useCallback((): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback((): void => {
    clearTimer();
    activeElRef.current = null;
    visibleElRef.current = null;
    pendingTextRef.current = '';
    setTip((prev) => (prev.visible || prev.anchor !== null ? { ...prev, visible: false, anchor: null } : prev));
  }, [clearTimer]);

  const show = useCallback((trigger: Element, text: string): void => {
    if (!trigger.isConnected || text.trim() === '') return;
    const rect = trigger.getBoundingClientRect();
    const anchor: TooltipAnchor = {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };
    activeElRef.current = trigger;
    visibleElRef.current = trigger;
    shownTextRef.current = text;
    // 先以 hidden 态渲染文本，再由 useLayoutEffect 测量浮层尺寸并定位后切换 is-visible，避免位置闪烁。
    setTip((prev) => ({ text, visible: false, anchor, left: prev.left, top: prev.top }));
  }, []);

  useEffect(() => {
    const handlePointerOver = (event: PointerEvent): void => {
      const trigger = resolveTrigger(event.target);
      if (!trigger) return;
      const text = absorbTitle(trigger);
      if (text.trim() === '') {
        if (activeElRef.current === trigger) hide();
        return;
      }
      if (activeElRef.current === trigger) {
        pendingTextRef.current = text;
        if (visibleElRef.current === trigger && shownTextRef.current !== text) {
          show(trigger, text);
        }
        return;
      }
      // 切换元素：重置 200ms 计时，并隐藏旧浮层
      clearTimer();
      activeElRef.current = trigger;
      visibleElRef.current = null;
      pendingTextRef.current = text;
      setTip((prev) => (prev.visible || prev.anchor !== null ? { ...prev, visible: false, anchor: null } : prev));
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (activeElRef.current !== trigger) return;
        const latest = absorbTitle(trigger) || pendingTextRef.current;
        if (latest.trim() === '') return;
        show(trigger, latest);
      }, TOOLTIP_HOVER_DELAY_MS);
    };

    const handlePointerOut = (event: PointerEvent): void => {
      const active = activeElRef.current;
      if (!active) return;
      const target = event.target;
      if (!(target instanceof Node) || !active.contains(target)) return;
      const related = event.relatedTarget;
      if (related instanceof Node && active.contains(related)) return;
      hide();
    };

    const handleFocusIn = (event: FocusEvent): void => {
      // 鼠标 pointerdown 引发的焦点不立刻弹提示（避免点击按钮时闪出 tooltip）
      if (Date.now() - lastPointerDownAtRef.current < POINTER_FOCUS_GUARD_MS) return;
      const trigger = resolveTrigger(event.target);
      if (!trigger) return;
      const text = absorbTitle(trigger);
      if (text.trim() === '') {
        if (activeElRef.current === trigger) hide();
        return;
      }
      clearTimer();
      activeElRef.current = trigger;
      pendingTextRef.current = text;
      show(trigger, text);
    };

    const handleFocusOut = (event: FocusEvent): void => {
      const active = activeElRef.current;
      if (!active) return;
      const target = event.target;
      if (!(target instanceof Node) || !active.contains(target)) return;
      const related = event.relatedTarget;
      if (related instanceof Node && active.contains(related)) return;
      hide();
    };

    const handlePointerDown = (): void => {
      lastPointerDownAtRef.current = Date.now();
      hide();
    };
    const handleDismiss = (): void => {
      hide();
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', handlePointerOver);
    document.addEventListener('pointerout', handlePointerOut);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerover', handlePointerOver);
      document.removeEventListener('pointerout', handlePointerOut);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
      document.removeEventListener('keydown', handleKeyDown);
      clearTimer();
    };
  }, [clearTimer, hide, show]);

  useLayoutEffect(() => {
    if (tip.visible || !tip.anchor) return;
    const el = tipRef.current;
    if (!el) return;
    const sizeRect = el.getBoundingClientRect();
    const anchor = tip.anchor;
    const position = computeTooltipPosition(
      anchor,
      { width: sizeRect.width, height: sizeRect.height },
      { width: window.innerWidth, height: window.innerHeight },
    );
    setTip((prev) =>
      prev.anchor === anchor && prev.text === tip.text && !prev.visible
        ? { ...prev, left: position.left, top: position.top, visible: true }
        : prev,
    );
  }, [tip]);

  return createPortal(
    <div
      ref={tipRef}
      id="app-tooltip"
      className={tip.visible ? 'app-tooltip is-visible' : 'app-tooltip'}
      role="tooltip"
      aria-hidden={tip.visible ? undefined : true}
      style={{ left: `${tip.left}px`, top: `${tip.top}px` }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}
