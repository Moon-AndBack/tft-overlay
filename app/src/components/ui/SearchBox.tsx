import { useRef } from 'react';
import { SearchIcon } from './icons';

export interface SearchBoxProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onClear: () => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

/** 搜索框：.search-box + 搜索图标 + .input.search-input + 清除按钮（空值时隐藏；清除后焦点回到输入框）。 */
export function SearchBox({ id, value, onChange, onClear, placeholder, ariaLabel, className }: SearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasValue = value !== '';

  const handleClear = () => {
    onClear();
    inputRef.current?.focus();
  };

  return (
    <div className={['search-box', className].filter(Boolean).join(' ')}>
      <span className="search-icon" aria-hidden="true">
        <SearchIcon />
      </span>
      <input
        ref={inputRef}
        id={id}
        type="search"
        className="input search-input"
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        value={value}
        aria-label={ariaLabel ?? placeholder ?? '搜索'}
        onChange={(event) => onChange(event.target.value)}
      />
      {hasValue ? (
        <button type="button" className="search-clear" title="清空搜索" aria-label="清空搜索" onClick={handleClear}>
          ×
        </button>
      ) : null}
    </div>
  );
}
