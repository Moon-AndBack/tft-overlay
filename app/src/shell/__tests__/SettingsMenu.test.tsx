import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isTauriRuntime, setTrayEnabled, settingsGet, settingsSet } from '../../api';
import { SettingsMenu, TRAY_ENABLED_SETTING_KEY } from '../SettingsMenu';

vi.mock('../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api')>();
  return {
    ...actual,
    isTauriRuntime: vi.fn(() => true),
    settingsGet: vi.fn(),
    settingsSet: vi.fn(),
    setTrayEnabled: vi.fn(),
  };
});

const isTauriRuntimeMock = vi.mocked(isTauriRuntime);
const settingsGetMock = vi.mocked(settingsGet);
const settingsSetMock = vi.mocked(settingsSet);
const setTrayEnabledMock = vi.mocked(setTrayEnabled);

beforeEach(() => {
  isTauriRuntimeMock.mockReset();
  isTauriRuntimeMock.mockReturnValue(true);
  settingsGetMock.mockReset();
  settingsGetMock.mockResolvedValue(null);
  settingsSetMock.mockReset();
  settingsSetMock.mockResolvedValue(undefined);
  setTrayEnabledMock.mockReset();
  setTrayEnabledMock.mockResolvedValue(undefined);
});

afterEach(cleanup);

function renderMenu(enabled = true) {
  const onChange = vi.fn();
  const utils = render(
    <SettingsMenu autoCollapseEnabled={enabled} onAutoCollapseChange={onChange} />,
  );
  return { onChange, ...utils };
}

function deferred<T = boolean>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('SettingsMenu', () => {
  it('齿轮按钮打开设置弹层，开关反映状态并回调切换，再次点击关闭', () => {
    const { onChange, rerender } = renderMenu(true);
    const trigger = screen.getByRole('button', { name: '设置' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('data-tauri-drag-region');
    // 齿轮图标为纯装饰：对辅助技术隐藏、不可聚焦，16px 视图框。
    const icon = trigger.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveAttribute('focusable', 'false');
    expect(icon).toHaveAttribute('viewBox', '0 0 16 16');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog', { name: '设置' });
    expect(dialog).toHaveClass('settings-popover');
    expect(screen.getByText('贴顶自动收起')).toBeInTheDocument();

    const toggle = screen.getByRole('switch', { name: '贴顶自动收起' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveClass('settings-switch', 'is-on');
    expect(toggle).toHaveFocus();

    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(false);
    // 切换后弹层保持打开
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();

    rerender(<SettingsMenu autoCollapseEnabled={false} onAutoCollapseChange={onChange} />);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).not.toHaveClass('is-on');

    fireEvent.click(trigger);
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('Escape 关闭并归还焦点；关闭按钮关闭；点击外部关闭；点击弹层内部不关闭', () => {
    renderMenu();
    const trigger = screen.getByRole('button', { name: '设置' });

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('switch', { name: '贴顶自动收起' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }));
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: '设置' });
    fireEvent.mouseDown(dialog);
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
  });

  it('窗口 resize 时关闭弹层', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
    fireEvent(window, new Event('resize'));
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
  });
});

describe('SettingsMenu 折叠态展开时序', () => {
  function renderWithBeforeOpen(onBeforeOpen: () => Promise<boolean>) {
    render(
      <SettingsMenu
        autoCollapseEnabled
        onAutoCollapseChange={vi.fn()}
        onBeforeOpen={onBeforeOpen}
      />,
    );
    return screen.getByRole('button', { name: '设置' });
  }

  it('点击设置先展开窗口，展开完成后才打开弹层', async () => {
    const gate = deferred<boolean>();
    const onBeforeOpen = vi.fn(() => gate.promise);
    const trigger = renderWithBeforeOpen(onBeforeOpen);

    fireEvent.click(trigger);
    expect(onBeforeOpen).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();

    await act(async () => {
      gate.resolve(true);
      await gate.promise;
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  });

  it('展开期间重复点击不会重复触发展开', async () => {
    const gate = deferred<boolean>();
    const onBeforeOpen = vi.fn(() => gate.promise);
    const trigger = renderWithBeforeOpen(onBeforeOpen);

    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(onBeforeOpen).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve(true);
      await gate.promise;
    });
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  });

  it('展开失败（抛错或返回 false）不打开弹层、不崩溃并 console.warn', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const gate = deferred<boolean>();
    const onBeforeOpen = vi.fn(() => gate.promise);
    const trigger = renderWithBeforeOpen(onBeforeOpen);

    fireEvent.click(trigger);
    await act(async () => {
      gate.reject(new Error('invoke 失败'));
      await gate.promise.catch(() => undefined);
    });
    expect(warnSpy).toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();

    // 第二次：展开逻辑返回 false（窗口未能恢复尺寸）同样不打开。
    const second = deferred<boolean>();
    onBeforeOpen.mockReturnValueOnce(second.promise);
    fireEvent.click(trigger);
    await act(async () => {
      second.resolve(false);
      await second.promise;
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
    warnSpy.mockRestore();
  });
});

describe('SettingsMenu 托盘开关', () => {
  async function flush(): Promise<void> {
    await act(async () => {
      for (let i = 0; i < 4; i += 1) await Promise.resolve();
    });
  }

  it('挂载时读取 trayEnabled 缺省值 true 并下发 setTrayEnabled(true)', async () => {
    renderMenu();
    await flush();
    expect(TRAY_ENABLED_SETTING_KEY).toBe('trayEnabled');
    expect(settingsGetMock).toHaveBeenCalledWith('trayEnabled');
    expect(setTrayEnabledMock).toHaveBeenCalledTimes(1);
    expect(setTrayEnabledMock).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    const toggle = screen.getByRole('switch', { name: '启用托盘图标' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveClass('settings-switch', 'is-on');
    expect(toggle).toHaveAttribute('title', '启用托盘图标：已开启');
    expect(screen.getByText('在系统托盘显示图标，关闭窗口时最小化到托盘。')).toBeInTheDocument();
  });

  it('已存 trayEnabled=false：开关关闭并下发 setTrayEnabled(false)', async () => {
    settingsGetMock.mockImplementation(async (key) =>
      key === TRAY_ENABLED_SETTING_KEY ? 'false' : null,
    );
    renderMenu();
    await flush();
    expect(setTrayEnabledMock).toHaveBeenCalledTimes(1);
    expect(setTrayEnabledMock).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    const toggle = screen.getByRole('switch', { name: '启用托盘图标' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).not.toHaveClass('is-on');
    expect(toggle).toHaveAttribute('title', '启用托盘图标：已关闭');
  });

  it('切换开关：持久化 settingsSet 并立即调用 setTrayEnabled', async () => {
    renderMenu();
    await flush();
    setTrayEnabledMock.mockClear();
    settingsSetMock.mockClear();

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    const toggle = screen.getByRole('switch', { name: '启用托盘图标' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).not.toHaveClass('is-on');
    expect(settingsSetMock).toHaveBeenLastCalledWith('trayEnabled', 'false');
    expect(setTrayEnabledMock).toHaveBeenLastCalledWith(false);

    fireEvent.click(toggle);
    await flush();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveClass('is-on');
    expect(settingsSetMock).toHaveBeenLastCalledWith('trayEnabled', 'true');
    expect(setTrayEnabledMock).toHaveBeenLastCalledWith(true);
    expect(settingsSetMock).toHaveBeenCalledTimes(2);
    expect(setTrayEnabledMock).toHaveBeenCalledTimes(2);
  });

  it('读取失败默认 true；保存或下发失败仅 warn 不崩溃', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settingsGetMock.mockRejectedValueOnce(new Error('数据库被锁定'));
    setTrayEnabledMock.mockResolvedValueOnce(undefined);
    renderMenu();
    await flush();
    expect(setTrayEnabledMock).toHaveBeenCalledTimes(1);
    expect(setTrayEnabledMock).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    const toggle = screen.getByRole('switch', { name: '启用托盘图标' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    settingsSetMock.mockRejectedValueOnce(new Error('写入失败'));
    setTrayEnabledMock.mockRejectedValueOnce(new Error('系统托盘图标不存在'));
    fireEvent.click(toggle);
    await flush();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('迟到的 settings_get 结果不覆盖用户切换', async () => {
    const gate = deferred<string | null>();
    settingsGetMock.mockReturnValueOnce(gate.promise);
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    const toggle = screen.getByRole('switch', { name: '启用托盘图标' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');

    await act(async () => {
      gate.resolve('true');
      await gate.promise;
    });
    await flush();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(setTrayEnabledMock).toHaveBeenCalledTimes(1);
    expect(setTrayEnabledMock).toHaveBeenCalledWith(false);
  });

  it('非 Tauri 环境跳过启动同步与下发', async () => {
    isTauriRuntimeMock.mockReturnValue(false);
    renderMenu();
    await flush();
    expect(settingsGetMock).not.toHaveBeenCalled();
    expect(setTrayEnabledMock).not.toHaveBeenCalled();
  });
});
