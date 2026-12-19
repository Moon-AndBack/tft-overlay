import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectField } from '../ui/SelectField';

const OPTIONS = [
  { value: 'PLATINUM+', label: '铂金+' },
  { value: 'DIAMOND', label: '钻石' },
  { value: 'MASTER', label: '大师' },
];

describe('SelectField（自绘下拉）', () => {
  it('无 label 时不渲染可见 label，触发器为 combobox 并带 aria-label / 当前值', () => {
    const { container } = render(
      <SelectField ariaLabel="段位" value="DIAMOND" options={OPTIONS} onChange={() => undefined} />,
    );
    expect(container.querySelector('label')).toBeNull();
    const trigger = screen.getByRole('combobox', { name: '段位' });
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveClass('select', 'select-trigger');
    expect(trigger).toHaveAttribute('aria-label', '段位');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('data-value', 'DIAMOND');
    expect(trigger).toHaveTextContent('钻石');
    expect(trigger.closest('.filter-field')).not.toBeNull();
  });

  it('有 label 时渲染可见 label 并通过 for/id 关联触发器', () => {
    const { container } = render(
      <SelectField label="时间窗" value="72" options={[{ value: '72', label: '近 3 天' }]} onChange={() => undefined} />,
    );
    const label = container.querySelector('label');
    expect(label).not.toBeNull();
    expect(label).toHaveTextContent('时间窗');
    const trigger = screen.getByLabelText('时间窗');
    expect(trigger.tagName).toBe('BUTTON');
    expect(label?.getAttribute('for')).toBe(trigger.id);
  });

  it('打开/关闭：点击触发器切换 aria-expanded，弹层挂到 body，选项带 aria-selected', () => {
    const { container } = render(
      <SelectField ariaLabel="段位" value="DIAMOND" options={OPTIONS} onChange={() => undefined} />,
    );
    const trigger = screen.getByRole('combobox', { name: '段位' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox', { name: '段位' });
    expect(container.contains(listbox)).toBe(false);
    expect(document.body.contains(listbox)).toBe(true);
    const options = within(listbox).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['铂金+', '钻石✓', '大师']);
    expect(options.map((option) => option.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(options[1]).toHaveClass('is-selected', 'is-highlighted');
    expect(trigger).toHaveAttribute('aria-activedescendant', options[1].id);

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('点击选项触发 onChange(value) 并关闭', () => {
    const onChange = vi.fn();
    render(<SelectField ariaLabel="段位" value="PLATINUM+" options={OPTIONS} onChange={onChange} />);
    fireEvent.click(screen.getByRole('combobox', { name: '段位' }));
    fireEvent.click(screen.getByRole('option', { name: '大师' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('MASTER');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('当前值不在 options 时补一个临时选项且不重复', () => {
    render(<SelectField ariaLabel="区域" value="kr" options={OPTIONS} onChange={() => undefined} />);
    const trigger = screen.getByRole('combobox', { name: '区域' });
    expect(trigger).toHaveAttribute('data-value', 'kr');
    expect(trigger).toHaveTextContent('kr');
    fireEvent.click(trigger);
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(OPTIONS.length + 1);
    expect(options[0]).toHaveAttribute('data-value', 'kr');
    expect(options[0]).toHaveTextContent('kr');
  });

  it('键盘：Enter 打开、上下键/Home/End 移动高亮、Enter 选择、Escape 关闭', () => {
    const onChange = vi.fn();
    render(<SelectField ariaLabel="段位" value="PLATINUM+" options={OPTIONS} onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: '段位' });
    trigger.focus();

    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const highlighted = () =>
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .findIndex((option) => option.classList.contains('is-highlighted'));

    expect(highlighted()).toBe(0);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(highlighted()).toBe(1);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(highlighted()).toBe(2);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(highlighted()).toBe(2);
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    expect(highlighted()).toBe(1);
    fireEvent.keyDown(trigger, { key: 'End' });
    expect(highlighted()).toBe(2);
    fireEvent.keyDown(trigger, { key: 'Home' });
    expect(highlighted()).toBe(0);

    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(trigger, { key: ' ' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('DIAMOND');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('点击外部关闭', () => {
    render(<SelectField ariaLabel="段位" value="DIAMOND" options={OPTIONS} onChange={() => undefined} />);
    const trigger = screen.getByRole('combobox', { name: '段位' });
    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('disabled：不可展开，带 disabled 与 aria-disabled', () => {
    render(<SelectField ariaLabel="段位" value="DIAMOND" options={OPTIONS} onChange={() => undefined} disabled />);
    const trigger = screen.getByRole('combobox', { name: '段位' });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('多实例同时只开一个：打开第二个会关闭第一个', () => {
    render(
      <>
        <SelectField label="甲" value="a" options={[{ value: 'a', label: 'A' }]} onChange={() => undefined} />
        <SelectField label="乙" value="b" options={[{ value: 'b', label: 'B' }]} onChange={() => undefined} />
      </>,
    );
    fireEvent.click(screen.getByRole('combobox', { name: '甲' }));
    expect(screen.getAllByRole('listbox')).toHaveLength(1);
    fireEvent.click(screen.getByRole('combobox', { name: '乙' }));
    expect(screen.getAllByRole('listbox')).toHaveLength(1);
    expect(screen.getByRole('combobox', { name: '甲' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('combobox', { name: '乙' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('长列表打开时把当前项滚入可视区', () => {
    const scrollSpy = vi.fn();
    const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollSpy });
    try {
      const many = Array.from({ length: 30 }, (_, index) => ({ value: `v${index}`, label: `选项 ${index}` }));
      render(<SelectField ariaLabel="长列表" value="v20" options={many} onChange={() => undefined} />);
      fireEvent.click(screen.getByRole('combobox', { name: '长列表' }));
      expect(scrollSpy).toHaveBeenCalled();
      const target = screen.getByRole('option', { name: '选项 20' });
      expect(scrollSpy.mock.instances[0]).toBe(target);
    } finally {
      if (descriptor) Object.defineProperty(Element.prototype, 'scrollIntoView', descriptor);
      else delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('viewport 底部空间不足时向上翻转，左右 clamp 8px', () => {
    const heightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('select-popup') ? 200 : 0;
      },
    });
    try {
      render(<SelectField ariaLabel="位置" value="a" options={[{ value: 'a', label: 'A' }]} onChange={() => undefined} />);
      const trigger = screen.getByRole('combobox', { name: '位置' });
      vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
        x: -20,
        y: 700,
        left: -20,
        top: 700,
        right: 100,
        bottom: 730,
        width: 120,
        height: 30,
        toJSON: () => ({}),
      } as DOMRect);
      fireEvent.click(trigger);
      const popup = screen.getByRole('listbox');
      expect(popup.style.left).toBe('8px');
      expect(popup.style.top).toBe('496px');
    } finally {
      if (heightDescriptor) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', heightDescriptor);
    }
  });

  it('className / selectClassName 透传', () => {
    render(
      <SelectField
        label="段位"
        value="DIAMOND"
        options={OPTIONS}
        onChange={() => undefined}
        className="field-extra"
        selectClassName="select-extra"
      />,
    );
    const trigger = screen.getByLabelText('段位');
    expect(trigger.parentElement).toHaveClass('filter-field', 'field-extra');
    expect(trigger).toHaveClass('select', 'select-trigger', 'select-extra');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
