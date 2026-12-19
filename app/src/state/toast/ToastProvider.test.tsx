import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './ToastProvider';

function Trigger() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast('普通提示')}>
        info
      </button>
      <button type="button" onClick={() => toast('出错了', 'error')}>
        error
      </button>
      <button type="button" onClick={() => toast('成功提示', 'success', 1000)}>
        custom
      </button>
      <button type="button" onClick={() => toast('重复文案')}>
        dup
      </button>
      <button type="button" onClick={() => toast('')}>
        blank
      </button>
    </div>
  );
}

function renderTrigger() {
  return render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('ToastProvider', () => {
  it('useToast 在 Provider 外抛错', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Trigger />)).toThrow('useToast 必须在 ToastProvider 内使用');
    spy.mockRestore();
  });

  it('渲染 toast 并生成对应 kind 类名与角色', () => {
    renderTrigger();
    fireEvent.click(screen.getByText('info'));
    fireEvent.click(screen.getByText('error'));
    const info = screen.getByText('普通提示');
    const error = screen.getByText('出错了');
    expect(info).toHaveClass('toast', 'toast-info');
    expect(info).toHaveAttribute('role', 'status');
    expect(error).toHaveClass('toast', 'toast-error');
    expect(error).toHaveAttribute('role', 'alert');
  });

  it('相同文案 700ms 内去重，超过后允许再次出现', () => {
    renderTrigger();
    fireEvent.click(screen.getByText('dup'));
    act(() => {
      vi.advanceTimersByTime(699);
    });
    fireEvent.click(screen.getByText('dup'));
    expect(screen.getAllByText('重复文案')).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByText('dup'));
    expect(screen.getAllByText('重复文案')).toHaveLength(2);
  });

  it('最多同时 4 条，超出丢弃最旧', () => {
    function Multi() {
      const toast = useToast();
      return (
        <button
          type="button"
          onClick={() => {
            toast('第 1 条');
            toast('第 2 条');
            toast('第 3 条');
            toast('第 4 条');
            toast('第 5 条');
          }}
        >
          burst
        </button>
      );
    }
    render(
      <ToastProvider>
        <Multi />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('burst'));
    const items = Array.from(document.querySelectorAll('.toast')).map((el) => el.textContent);
    expect(items).toEqual(['第 2 条', '第 3 条', '第 4 条', '第 5 条']);
  });

  it('默认时长 error=3600 其余 2400；到期加 is-leaving，200ms 后移除', () => {
    renderTrigger();
    fireEvent.click(screen.getByText('info'));
    const info = screen.getByText('普通提示');
    act(() => {
      vi.advanceTimersByTime(2399);
    });
    expect(info).not.toHaveClass('is-leaving');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(info).toHaveClass('is-leaving');
    act(() => {
      vi.advanceTimersByTime(199);
    });
    expect(screen.queryByText('普通提示')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('普通提示')).toBeNull();

    fireEvent.click(screen.getByText('error'));
    const error = screen.getByText('出错了');
    act(() => {
      vi.advanceTimersByTime(3599);
    });
    expect(error).not.toHaveClass('is-leaving');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(error).toHaveClass('is-leaving');
  });

  it('支持自定义 duration；空白文案被忽略', () => {
    renderTrigger();
    fireEvent.click(screen.getByText('blank'));
    expect(document.querySelectorAll('.toast')).toHaveLength(0);

    fireEvent.click(screen.getByText('custom'));
    const el = screen.getByText('成功提示');
    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(el).not.toHaveClass('is-leaving');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(el).toHaveClass('is-leaving');
  });
});
