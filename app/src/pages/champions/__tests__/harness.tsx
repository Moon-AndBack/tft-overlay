import { act, render } from '@testing-library/react';
import type { ShellContextValue } from '../../../state/shell/ShellProvider';
import { ShellProvider, useShell } from '../../../state/shell/ShellProvider';
import { FiltersProvider } from '../../../state/filters/FiltersProvider';
import { ToastProvider } from '../../../state/toast/ToastProvider';
import { ChampionsPage } from '../index';

export interface ShellBox {
  current: ShellContextValue | null;
}

function ShellSpy({ box }: { box: ShellBox }) {
  box.current = useShell();
  return <span data-testid="shell-page">{box.current.activePage}</span>;
}

/** 以与 App 相同的 Provider 顺序渲染英雄页，并暴露 ShellContext（刷新/导航/状态）供断言。 */
export function renderChampionsPage() {
  const box: ShellBox = { current: null };
  const utils = render(
    <ToastProvider>
      <FiltersProvider>
        <ShellProvider>
          <ShellSpy box={box} />
          <ChampionsPage params={{}} />
        </ShellProvider>
      </FiltersProvider>
    </ToastProvider>,
  );
  return { box, ...utils };
}

/** 冲刷微任务（包在 act 中，确保 query 状态更新已提交）。 */
export async function flushPromises(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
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
