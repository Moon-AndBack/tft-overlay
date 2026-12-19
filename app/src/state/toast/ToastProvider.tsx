/**
 * 全局 Toast Provider（对齐旧版 toast 语义）：
 * - 最多同时 4 条（超出丢弃最旧，保留最新）
 * - 相同文案 700ms 内去重
 * - 默认时长 error=3600ms，其余 2400ms；支持自定义 duration
 * - 到期加 leaving（200ms 后移除）；卸载清理所有定时器
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ToastViewport } from '../../components/ui/ToastViewport';
import type { ToastItem, ToastKind } from '../../components/ui/ToastViewport';

export type ToastFn = (text: string, kind?: ToastKind, duration?: number) => void;

const MAX_TOASTS = 4;
const DEDUPE_MS = 700;
const LEAVE_MS = 200;
const ERROR_DURATION_MS = 3600;
const DEFAULT_DURATION_MS = 2400;

const ToastContext = createContext<ToastFn | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const lastRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const toast = useCallback<ToastFn>((text, kind = 'info', duration) => {
    const message = text === null || text === undefined ? '' : String(text);
    if (!message) return;

    const now = Date.now();
    if (message === lastRef.current.text && now - lastRef.current.time < DEDUPE_MS) return;
    lastRef.current = { text: message, time: now };

    const id = ++idRef.current;
    const toastKind: ToastKind = kind === 'error' || kind === 'success' || kind === 'warn' ? kind : 'info';
    setToasts((prev) => {
      const next = [...prev, { id, text: message, kind: toastKind }];
      return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
    });

    const ms =
      typeof duration === 'number' && duration > 0
        ? duration
        : toastKind === 'error'
          ? ERROR_DURATION_MS
          : DEFAULT_DURATION_MS;

    const leaveTimer = setTimeout(() => {
      timersRef.current.delete(leaveTimer);
      setToasts((prev) => prev.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
      const removeTimer = setTimeout(() => {
        timersRef.current.delete(removeTimer);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, LEAVE_MS);
      timersRef.current.add(removeTimer);
    }, ms);
    timersRef.current.add(leaveTimer);
  }, []);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <ToastViewport toasts={toasts} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFn {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error('useToast 必须在 ToastProvider 内使用');
  return toast;
}
