/**
 * 装备页数据派生与搜索防抖 hooks（页面私有）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ItemsGuideResponse } from '../../types';
import { buildGuideModel } from './itemCraftLogic';
import type { GuideModel } from './itemCraftLogic';

/** 由装备图鉴响应派生归一化模型（响应为 null 时返回空模型）。 */
export function useGuideModel(data: ItemsGuideResponse | null): GuideModel {
  return useMemo(() => buildGuideModel(data), [data]);
}

export interface DebouncedSearchState {
  /** 输入框即时值（受控） */
  input: string;
  /** 140ms 防抖后用于过滤内容区的值 */
  applied: string;
  /** 输入变化：立即更新 input，延迟更新 applied */
  change: (value: string) => void;
  /** 清空：立即取消待触发更新并同时清空 input / applied */
  clear: () => void;
  /** 立即把当前 input 应用到 applied（用于切换视图/分类前对齐旧即时 search 语义） */
  flush: () => void;
}

/** 搜索输入防抖（默认 140ms，对齐旧 items.js 的 debounce(renderContent, 140)）。 */
export function useDebouncedSearch(delay = 140): DebouncedSearchState {
  const [input, setInput] = useState('');
  const [applied, setApplied] = useState('');
  const inputRef = useRef(input);
  inputRef.current = input;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback((): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  const change = useCallback(
    (value: string): void => {
      setInput(value);
      inputRef.current = value;
      cancel();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setApplied(inputRef.current);
      }, delay);
    },
    [cancel, delay],
  );

  const clear = useCallback((): void => {
    cancel();
    setInput('');
    inputRef.current = '';
    setApplied('');
  }, [cancel]);

  const flush = useCallback((): void => {
    cancel();
    setApplied(inputRef.current);
  }, [cancel]);

  return { input, applied, change, clear, flush };
}
