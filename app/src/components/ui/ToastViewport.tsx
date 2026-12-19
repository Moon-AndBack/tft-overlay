export type ToastKind = 'info' | 'success' | 'warn' | 'error';

export interface ToastItem {
  id: number | string;
  text: string;
  kind: ToastKind;
  leaving?: boolean;
}

export interface ToastViewportProps {
  toasts: readonly ToastItem[];
}

/** 全局 Toast 浮层：固定 #toast-root.toast-root；每条 .toast.toast-{kind}（+ is-leaving），error=alert 其余=status。 */
export function ToastViewport({ toasts }: ToastViewportProps) {
  return (
    <div id="toast-root" className="toast-root" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={['toast', `toast-${toast.kind}`, toast.leaving ? 'is-leaving' : ''].filter(Boolean).join(' ')}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          {toast.text}
        </div>
      ))}
    </div>
  );
}
