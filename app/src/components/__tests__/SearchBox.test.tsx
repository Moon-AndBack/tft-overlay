import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SearchBox } from '../ui/SearchBox';

function ControlledSearch({ onClearSpy }: { onClearSpy?: () => void }) {
  const [value, setValue] = useState('');
  return (
    <SearchBox
      id="test-search"
      value={value}
      onChange={setValue}
      onClear={() => {
        setValue('');
        onClearSpy?.();
      }}
      placeholder="搜索阵容"
      ariaLabel="搜索阵容"
    />
  );
}

describe('SearchBox', () => {
  it('空值时不渲染清除按钮；有值时可清空并让焦点回到输入框', () => {
    const onClearSpy = vi.fn();
    const { container } = render(<ControlledSearch onClearSpy={onClearSpy} />);
    const input = screen.getByRole('searchbox', { name: '搜索阵容' });
    expect(input).toHaveClass('input', 'search-input');
    expect(input).toHaveAttribute('id', 'test-search');
    expect(container.querySelector('.search-box .search-icon svg')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '清空搜索' })).toBeNull();

    fireEvent.change(input, { target: { value: '狐狸' } });
    expect(input).toHaveValue('狐狸');
    const clear = screen.getByRole('button', { name: '清空搜索' });
    expect(clear).toHaveClass('search-clear');
    expect(clear).toHaveAttribute('title', '清空搜索');

    fireEvent.click(clear);
    expect(onClearSpy).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('button', { name: '清空搜索' })).toBeNull();
  });

  it('受控调用 onChange / onClear 回调', () => {
    const onChange = vi.fn();
    const onClear = vi.fn();
    render(<SearchBox value="已输入" onChange={onChange} onClear={onClear} placeholder="搜索英雄" className="extra" />);
    const input = screen.getByRole('searchbox', { name: '搜索英雄' });
    expect(input.parentElement).toHaveClass('search-box', 'extra');
    fireEvent.change(input, { target: { value: '新值' } });
    expect(onChange).toHaveBeenCalledWith('新值');
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input).toHaveFocus();
  });
});
