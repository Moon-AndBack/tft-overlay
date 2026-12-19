import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

const mocks = vi.hoisted(() => ({
  render: vi.fn(),
  createRoot: vi.fn(),
}));

vi.mock('react-dom/client', () => ({
  createRoot: (el: Element | null) => {
    mocks.createRoot(el);
    return { render: mocks.render };
  },
}));

vi.mock('../../App', () => ({
  default: function MockApp() {
    return null;
  },
}));

vi.mock('../PeekWindow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../PeekWindow')>();
  return {
    ...actual,
    PeekWindow: function MockPeekWindow() {
      return null;
    },
  };
});

vi.mock('../TrayMenu', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../TrayMenu')>();
  return {
    ...actual,
    TrayMenu: function MockTrayMenu() {
      return null;
    },
  };
});

import App from '../../App';
import { PeekWindow } from '../PeekWindow';
import { TrayMenu } from '../TrayMenu';

function prepareRoot(): HTMLElement {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  return root;
}

function renderedElement(): ReactElement {
  const call = mocks.render.mock.calls[0];
  if (!call) throw new Error('入口未调用 render');
  return call[0] as ReactElement;
}

beforeEach(() => {
  vi.resetModules();
  mocks.render.mockReset();
  mocks.createRoot.mockReset();
  document.documentElement.classList.remove('is-peek-window', 'is-tray-menu');
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
  document.documentElement.classList.remove('is-peek-window', 'is-tray-menu');
  document.body.innerHTML = '';
});

describe('main.tsx 入口分流', () => {
  it('无 peek 参数：渲染主应用 App，不加 is-peek-window', async () => {
    window.history.replaceState({}, '', '/');
    const root = prepareRoot();
    await import('../../main');

    expect(mocks.createRoot).toHaveBeenCalledWith(root);
    expect(mocks.render).toHaveBeenCalledTimes(1);
    expect(renderedElement().type).toBe(App);
    expect(document.documentElement).not.toHaveClass('is-peek-window');
  });

  it('?peek=1：只渲染轻量 PeekWindow（不渲染 App），html 加 is-peek-window', async () => {
    window.history.replaceState({}, '', '/?peek=1');
    const root = prepareRoot();
    await import('../../main');

    expect(mocks.createRoot).toHaveBeenCalledWith(root);
    expect(mocks.render).toHaveBeenCalledTimes(1);
    expect(renderedElement().type).toBe(PeekWindow);
    expect(renderedElement().type).not.toBe(App);
    expect(document.documentElement).toHaveClass('is-peek-window');
  });

  it('?tray-menu=1：只渲染轻量 TrayMenu（不渲染 App/PeekWindow），html 加 is-tray-menu', async () => {
    window.history.replaceState({}, '', '/?tray-menu=1');
    const root = prepareRoot();
    await import('../../main');

    expect(mocks.createRoot).toHaveBeenCalledWith(root);
    expect(mocks.render).toHaveBeenCalledTimes(1);
    expect(renderedElement().type).toBe(TrayMenu);
    expect(renderedElement().type).not.toBe(App);
    expect(renderedElement().type).not.toBe(PeekWindow);
    expect(document.documentElement).toHaveClass('is-tray-menu');
    expect(document.documentElement).not.toHaveClass('is-peek-window');
  });

  it('同时带 peek 与 tray-menu 参数时 peek 优先，不加 is-tray-menu', async () => {
    window.history.replaceState({}, '', '/?peek=1&tray-menu=1');
    prepareRoot();
    await import('../../main');

    expect(renderedElement().type).toBe(PeekWindow);
    expect(document.documentElement).toHaveClass('is-peek-window');
    expect(document.documentElement).not.toHaveClass('is-tray-menu');
  });
});
