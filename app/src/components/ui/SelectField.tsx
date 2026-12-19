/**
 * 自绘下拉选择（Win11 dark 亚克力弹层）：
 * - 触发器为 <button role="combobox">，沿用 .select 外观；弹层经 createPortal 挂到 body。
 * - 键盘：Enter/Space/ArrowDown/ArrowUp 打开；上下键移动高亮；Home/End；Enter 选择；Escape 关闭。
 * - 点击外部 / 滚动（弹层内部滚动除外）/ 窗口 resize / 其他下拉打开时关闭；同一时刻只允许一个下拉打开。
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps {
  /** 可见标签；缺省时不渲染 label 元素，仅给触发器加 aria-label */
  label?: string;
  ariaLabel?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  id?: string;
  disabled?: boolean;
  className?: string;
  selectClassName?: string;
}

interface PopupPosition {
  left: number;
  top: number;
  minWidth: number;
  maxHeight: number;
}

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 4;

/** 当前打开的下拉关闭函数（全局唯一，保证同时只开一个）。 */
let activeDropdownClose: (() => void) | null = null;

export function SelectField({
  label,
  ariaLabel,
  value,
  options,
  onChange,
  id,
  disabled,
  className,
  selectClassName,
}: SelectFieldProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const listboxId = `${triggerId}-listbox`;
  const current = String(value);

  const list = useMemo<SelectOption[]>(() => {
    const source = Array.isArray(options) ? options : [];
    const found = source.some((option) => String(option.value) === current);
    return found ? [...source] : [{ value: current, label: current }, ...source];
  }, [options, current]);

  const currentLabel = list.find((option) => String(option.value) === current)?.label ?? current;

  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [position, setPosition] = useState<PopupPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);

  const close = useCallback((): void => {
    setOpen(false);
    setPosition(null);
  }, []);

  const openMenu = useCallback((): void => {
    if (disabled) return;
    activeDropdownClose?.();
    activeDropdownClose = close;
    const selectedIndex = list.findIndex((option) => String(option.value) === current);
    setHighlight(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }, [close, current, disabled, list]);

  const commit = useCallback(
    (index: number): void => {
      const option = list[index];
      if (!option) return;
      onChange(option.value);
      close();
      triggerRef.current?.focus();
    },
    [close, list, onChange],
  );

  const handleTriggerClick = useCallback((): void => {
    if (open) close();
    else openMenu();
  }, [close, open, openMenu]);

  const handleTriggerKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
      if (disabled) return;
      switch (event.key) {
        case 'Enter':
        case ' ':
          event.preventDefault();
          if (open) commit(highlight);
          else openMenu();
          break;
        case 'ArrowDown':
          event.preventDefault();
          if (open) setHighlight((prev) => Math.min(prev + 1, list.length - 1));
          else openMenu();
          break;
        case 'ArrowUp':
          event.preventDefault();
          if (open) setHighlight((prev) => Math.max(prev - 1, 0));
          else openMenu();
          break;
        case 'Home':
          if (open) {
            event.preventDefault();
            setHighlight(0);
          }
          break;
        case 'End':
          if (open) {
            event.preventDefault();
            setHighlight(list.length - 1);
          }
          break;
        case 'Escape':
          if (open) {
            event.preventDefault();
            close();
          }
          break;
        case 'Tab':
          if (open) close();
          break;
        default:
          break;
      }
    },
    [close, commit, disabled, highlight, list.length, open, openMenu],
  );

  // 弹层定位：触发器下方；超出视口底部则翻到上方；左右 clamp 8px。
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const popup = popupRef.current;
    const popupHeight = popup?.offsetHeight ?? 0;
    const popupWidth = popup?.offsetWidth ?? rect.width;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - popupWidth - VIEWPORT_MARGIN);
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.left), maxLeft);
    let top = rect.bottom + TRIGGER_GAP;
    if (popupHeight && top + popupHeight > viewportHeight - VIEWPORT_MARGIN) {
      const above = rect.top - popupHeight - TRIGGER_GAP;
      if (above >= VIEWPORT_MARGIN) top = above;
    }
    setPosition({
      left,
      top,
      minWidth: Math.max(rect.width, 120),
      maxHeight: Math.max(120, viewportHeight - VIEWPORT_MARGIN * 2),
    });
  }, [open, list.length]);

  // 打开时把高亮项滚入可视区。
  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[highlight];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, highlight]);

  // 点击外部 / 滚动（capture）/ 窗口 resize 关闭。
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      close();
    };
    const onScroll = (event: Event): void => {
      const target = event.target;
      if (target instanceof Node && popupRef.current?.contains(target)) return;
      close();
    };
    const onResize = (): void => close();
    document.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  // 卸载时释放全局占位。
  useEffect(
    () => () => {
      if (activeDropdownClose === close) activeDropdownClose = null;
    },
    [close],
  );

  const accessibleName = ariaLabel ?? label;
  const activeOptionId = open && list.length ? `${triggerId}-option-${highlight}` : undefined;

  return (
    <div className={['filter-field', className].filter(Boolean).join(' ')}>
      {label ? <label htmlFor={triggerId}>{label}</label> : null}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        className={['select', 'select-trigger', selectClassName].filter(Boolean).join(' ')}
        aria-label={accessibleName ?? undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-disabled={disabled || undefined}
        title={accessibleName ?? undefined}
        data-value={current}
        disabled={disabled}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="select-value">{currentLabel}</span>
        <svg className="select-chevron" viewBox="0 0 10 6" aria-hidden="true" focusable="false">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open
        ? createPortal(
            <div
              ref={popupRef}
              id={listboxId}
              role="listbox"
              aria-label={accessibleName ?? undefined}
              className="select-popup"
              style={
                position
                  ? {
                      left: position.left,
                      top: position.top,
                      minWidth: position.minWidth,
                      maxHeight: position.maxHeight,
                    }
                  : undefined
              }
            >
              {list.map((option, index) => {
                const selected = String(option.value) === current;
                const optionClass = [
                  'select-option',
                  index === highlight ? 'is-highlighted' : '',
                  selected ? 'is-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <div
                    key={`${option.value}-${index}`}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    id={`${triggerId}-option-${index}`}
                    role="option"
                    aria-selected={selected}
                    data-value={option.value}
                    className={optionClass}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlight(index)}
                    onClick={() => commit(index)}
                  >
                    <span className="select-option-label">{option.label}</span>
                    {selected ? (
                      <span className="select-option-check" aria-hidden="true">
                        ✓
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
