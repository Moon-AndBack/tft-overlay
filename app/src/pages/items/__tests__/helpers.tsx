import { act, render } from '@testing-library/react';
import { ToastProvider } from '../../../state/toast/ToastProvider';
import { FiltersProvider } from '../../../state/filters/FiltersProvider';
import { ShellProvider, useShell } from '../../../state/shell/ShellProvider';
import type { ShellContextValue } from '../../../state/shell/ShellProvider';
import { ItemsPage } from '../index';

export interface ShellBox {
  current: ShellContextValue | null;
}

function ShellSpy({ box }: { box: ShellBox }) {
  box.current = useShell();
  return null;
}

/** 渲染装备页（含 Toast / Filters / Shell 三个 Provider），并暴露 Shell 上下文供断言状态与刷新。 */
export function renderItemsPage() {
  const box: ShellBox = { current: null };
  const utils = render(
    <ToastProvider>
      <FiltersProvider>
        <ShellProvider>
          <ShellSpy box={box} />
          <ItemsPage params={{}} />
        </ShellProvider>
      </FiltersProvider>
    </ToastProvider>,
  );
  return { box, ...utils };
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export async function flush(times = 6): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

export function q(root: ParentNode, selector: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`未找到元素：${selector}`);
  return el;
}

export function qa(root: ParentNode, selector: string): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector));
}
