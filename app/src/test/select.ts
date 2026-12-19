/**
 * SelectField（自绘下拉）测试辅助：
 * 打开弹层后按 role=option 读取/点击，关闭用 Escape（焦点始终留在触发器）。
 */
import { fireEvent, screen, within } from '@testing-library/react';

export function selectTrigger(name: string): HTMLElement {
  return screen.getByRole('combobox', { name });
}

/** 当前选中值（触发器 data-value）。 */
export function selectValue(name: string): string | null {
  return selectTrigger(name).getAttribute('data-value');
}

/** 当前选中项展示文案。 */
export function selectLabel(name: string): string {
  return selectTrigger(name).querySelector('.select-value')?.textContent ?? '';
}

/** 展开下拉并返回 listbox 容器（已展开时直接返回）。 */
export function openSelect(name: string): HTMLElement {
  const trigger = selectTrigger(name);
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
  const listboxId = trigger.getAttribute('aria-controls');
  const listbox = listboxId ? document.getElementById(listboxId) : null;
  if (!listbox) throw new Error(`下拉「${name}」未展开`);
  return listbox;
}

export function closeSelect(name: string): void {
  const trigger = selectTrigger(name);
  if (trigger.getAttribute('aria-expanded') === 'true') fireEvent.keyDown(trigger, { key: 'Escape' });
}

/** 读取全部选项 [{value,label}] 并恢复关闭状态。 */
export function selectOptions(name: string): Array<{ value: string; label: string }> {
  const listbox = openSelect(name);
  const options = within(listbox)
    .getAllByRole('option')
    .map((el) => ({
      value: el.getAttribute('data-value') ?? '',
      label: el.querySelector('.select-option-label')?.textContent ?? '',
    }));
  closeSelect(name);
  return options;
}

/** 展开并点击指定文案的选项。 */
export function chooseOption(name: string, option: string): void {
  const listbox = openSelect(name);
  fireEvent.click(within(listbox).getByRole('option', { name: option }));
}
