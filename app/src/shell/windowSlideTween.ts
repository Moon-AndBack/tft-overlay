/**
 * 主窗口收起/展开的竖向位置补间（rAF 驱动 setPosition，物理像素）。
 * - 时间插值 ease-out（easeOutCubic），每帧取整，末帧强制精确落到 toY；
 * - 最小移动间隔 8ms（适配 150Hz 高刷，避免串行 IPC 堆积），每次 setPosition 串行 await；
 * - prefers-reduced-motion: reduce 时一步到位；
 * - 不抛错：返回 'completed' | 'cancelled' | 'failed'（取消/异常由调用方决定后续）。
 */
import { windowOuterPosition, windowSetPosition } from '../api';

/** 相邻两次 setPosition 的最小间隔（毫秒），用于高刷屏节流。 */
export const SLIDE_MIN_FRAME_INTERVAL_MS = 8;

export type SlideWindowOutcome = 'completed' | 'cancelled' | 'failed';

export interface SlideWindowYOptions {
  /** 滑动期间保持不变的物理 x 坐标；缺省或非有限数时读取当前窗口外框位置。 */
  x?: number;
  /** 取消信号；中止后尽快以 'cancelled' 结束并停止后续帧。 */
  signal?: AbortSignal;
  /** 覆盖 setPosition 实现（测试注入）；默认 windowSetPosition。 */
  setPosition?: (x: number, y: number) => Promise<void>;
  /** 覆盖 rAF 调度（测试注入）。 */
  requestFrame?: (cb: FrameRequestCallback) => number;
  cancelFrame?: (frameId: number) => void;
  /** 覆盖时间源（测试注入）；默认 performance.now。 */
  now?: () => number;
  /** 覆盖减少动态效果判定；默认读取 matchMedia('(prefers-reduced-motion: reduce)')。 */
  reducedMotion?: boolean;
}

/** 三次 ease-out（t∈[0,1] → [0,1]，端点精确 0/1）。 */
export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/** 系统是否开启「减少动态效果」；非浏览器/MatchMedia 不可用/异常返回 false。 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

function defaultNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** 取整到物理像素并把 -0 归一为 0。 */
function roundPixel(value: number): number {
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

/**
 * 把主窗口 y 从 fromY 补间到 toY（x 保持不变），返回结束原因。
 * 取消（signal）或任一帧 setPosition 失败时提前结束，不再继续后续帧。
 */
export async function slideWindowY(
  fromY: number,
  toY: number,
  durationMs: number,
  options: SlideWindowYOptions = {},
): Promise<SlideWindowOutcome> {
  if (!Number.isFinite(fromY) || !Number.isFinite(toY)) return 'failed';
  const setPosition = options.setPosition ?? windowSetPosition;
  const targetY = roundPixel(toY);

  let x = options.x;
  if (x === undefined || !Number.isFinite(x)) {
    const pos = await windowOuterPosition();
    if (!pos) return 'failed';
    x = pos.x;
  }
  const xFixed = roundPixel(x);
  const signal = options.signal;
  if (signal?.aborted) return 'cancelled';

  const stepToTarget = async (): Promise<SlideWindowOutcome> => {
    try {
      await setPosition(xFixed, targetY);
      return signal?.aborted ? 'cancelled' : 'completed';
    } catch {
      return 'failed';
    }
  };

  const reduced = options.reducedMotion ?? prefersReducedMotion();
  if (reduced || !(durationMs > 0) || roundPixel(fromY) === targetY) return stepToTarget();

  const requestFrame =
    options.requestFrame ??
    (typeof requestAnimationFrame === 'function'
      ? (cb: FrameRequestCallback): number => requestAnimationFrame(cb)
      : null);
  if (!requestFrame) return stepToTarget();
  const cancelFrame = options.cancelFrame ?? ((id: number): void => cancelAnimationFrame(id));
  const now = options.now ?? defaultNow;

  return new Promise<SlideWindowOutcome>((resolve) => {
    let finished = false;
    let frameId = 0;
    let lastMoveAt = -Infinity;
    const start = now();

    const cleanup = (): void => {
      if (frameId) {
        try {
          cancelFrame(frameId);
        } catch {
          /* 取消失败忽略 */
        }
        frameId = 0;
      }
      signal?.removeEventListener('abort', onAbort);
    };
    const finish = (outcome: SlideWindowOutcome): void => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(outcome);
    };
    const onAbort = (): void => finish('cancelled');
    signal?.addEventListener('abort', onAbort, { once: true });

    const tick = (): void => {
      if (finished) return;
      if (signal?.aborted) {
        finish('cancelled');
        return;
      }
      const current = now();
      const t = Math.min(1, Math.max(0, (current - start) / durationMs));
      const isFinal = t >= 1;
      if (!isFinal && current - lastMoveAt < SLIDE_MIN_FRAME_INTERVAL_MS) {
        frameId = requestFrame(tick);
        return;
      }
      lastMoveAt = current;
      const y = isFinal ? targetY : roundPixel(fromY + (toY - fromY) * easeOutCubic(t));
      let pending: Promise<void>;
      try {
        pending = setPosition(xFixed, y);
      } catch {
        finish('failed');
        return;
      }
      Promise.resolve(pending).then(
        () => {
          if (finished) return;
          if (isFinal) {
            finish('completed');
            return;
          }
          if (signal?.aborted) {
            finish('cancelled');
            return;
          }
          frameId = requestFrame(tick);
        },
        () => finish('failed'),
      );
    };

    frameId = requestFrame(tick);
  });
}
