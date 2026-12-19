/**
 * 防抖（与旧版 util 的 debounce 一致）：返回函数带 cancel() / flush()。
 */

export interface DebouncedFunction<Args extends unknown[]> {
  (...args: Args): void;
  /** 取消尚未触发的调用并清空参数。 */
  cancel(): void;
  /** 立即执行尚未触发的调用（无待执行调用则无操作）。 */
  flush(): void;
}

/**
 * 防抖包装。wait 缺省（或非数字）时使用 200ms。
 * 保留调用时的 this 与最新一次参数；连续调用会重置计时。
 */
export function debounce<Args extends unknown[]>(
  fn: (...args: Args) => void,
  wait?: number,
): DebouncedFunction<Args> {
  const ms = typeof wait === 'number' ? wait : 200;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastArgs: Args | null = null;
  let lastSelf: unknown = null;

  const invoke = (): void => {
    if (lastArgs === null) return;
    const args = lastArgs;
    const self = lastSelf;
    lastArgs = null;
    lastSelf = null;
    Reflect.apply(fn, self, args);
  };

  function cancel(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    lastArgs = null;
    lastSelf = null;
  }

  function flush(): void {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    invoke();
  }

  const debounced = function (this: unknown, ...args: Args): void {
    lastArgs = args;
    lastSelf = this;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      invoke();
    }, ms);
  };

  return Object.assign(debounced, { cancel, flush });
}
