import { useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { act, render } from '@testing-library/react';
import type { Comp } from '../../../types';
import type { PageParams } from '../../../shell/nav';
import { CompareProvider, useCompare } from '../../../state/compare/CompareProvider';
import type { CompareContextValue } from '../../../state/compare/CompareProvider';
import { FavoritesProvider, useFavorites } from '../../../state/favorites/FavoritesProvider';
import type { FavoritesContextValue } from '../../../state/favorites/FavoritesProvider';
import { FiltersProvider, useFilters } from '../../../state/filters/FiltersProvider';
import type { FiltersContextValue } from '../../../state/filters/FiltersProvider';
import { ShellProvider, useShell } from '../../../state/shell/ShellProvider';
import type { ShellContextValue } from '../../../state/shell/ShellProvider';
import { ToastProvider } from '../../../state/toast/ToastProvider';
import { FavoritesPage } from '..';

export interface ProbeBox {
  shell: ShellContextValue | null;
  compare: CompareContextValue | null;
  favorites: FavoritesContextValue | null;
  filters: FiltersContextValue | null;
}

function isParamsObject(value: unknown): value is PageParams {
  return value !== null && typeof value === 'object';
}

function Probes({ box }: { box: ProbeBox }) {
  box.shell = useShell();
  box.compare = useCompare();
  box.favorites = useFavorites();
  box.filters = useFilters();
  return null;
}

function Gate({
  rawParams,
  seedBasket,
  children,
}: {
  rawParams?: unknown;
  seedBasket?: readonly Comp[];
  children: ReactNode;
}) {
  const shell = useShell();
  const compare = useCompare();
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    if (seedBasket) {
      for (const comp of seedBasket) compare.addCompare(comp);
    }
    const params: PageParams = isParamsObject(rawParams) ? rawParams : {};
    shell.navigate('favorites', params);
    setReady(true);
    // 仅在挂载时注入路由参数 / 对比篮种子
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return ready ? <>{children}</> : null;
}

export function TestProviders({
  children,
  probes,
}: {
  children: ReactNode;
  probes?: ProbeBox;
}) {
  return (
    <ToastProvider>
      <FiltersProvider>
        <FavoritesProvider>
          <CompareProvider>
            <ShellProvider>
              {probes ? <Probes box={probes} /> : null}
              {children}
            </ShellProvider>
          </CompareProvider>
        </FavoritesProvider>
      </FiltersProvider>
    </ToastProvider>
  );
}

export interface RenderFavoritesOptions {
  /** 路由参数（允许旧形态 { view: 'compare' } 直接传入） */
  params?: unknown;
  /** 预置对比篮内容（按顺序加入） */
  seedBasket?: readonly Comp[];
}

export function renderFavoritesPage(options: RenderFavoritesOptions = {}) {
  const probes: ProbeBox = { shell: null, compare: null, favorites: null, filters: null };
  const utils = render(
    <TestProviders probes={probes}>
      <Gate rawParams={options.params} seedBasket={options.seedBasket}>
        <FavoritesPage />
      </Gate>
    </TestProviders>,
  );
  return { ...utils, probes };
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export async function flush(times = 4): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

export function toastTexts(): string[] {
  return Array.from(document.querySelectorAll('#toast-root .toast')).map(
    (el) => el.textContent ?? '',
  );
}
