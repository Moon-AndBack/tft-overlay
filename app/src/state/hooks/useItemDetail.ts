/**
 * 装备详情（opgg_item_detail，含统计摘要与全量适配英雄）hooks：
 * - useItemDetail(key, params, errorToastPrefix?)：按 key / region / tier 立即请求（不走 dataCache），可选失败 toast
 * - useItemDetailMap(region, tier)：每 key 会话级状态，首次展开才请求；每 key 成功加载一次；retry 强制重拉
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemDetailResponse } from '../../types';
import { itemDetail as apiItemDetail } from '../../api';
import type { ItemDetailParams } from '../../api';
import { errorMessage } from '../../api/errors';
import { useToast } from '../toast/ToastProvider';

const DETAIL_ERROR_TOAST_MS = 3200;

export interface ItemDetailQueryResult {
  data: ItemDetailResponse | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

interface ItemDetailState {
  data: ItemDetailResponse | null;
  loading: boolean;
  error: string | null;
}

function normalizeParamText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function buildParams(region: string | undefined, tier: string | undefined): ItemDetailParams {
  const out: ItemDetailParams = {};
  if (region !== undefined) out.region = region;
  if (tier !== undefined) out.tier = tier;
  return out;
}

export function useItemDetail(
  key: string | null,
  params: ItemDetailParams,
  errorToastPrefix?: string,
): ItemDetailQueryResult {
  const toast = useToast();
  const target = typeof key === 'string' ? key.trim() : '';
  const region = normalizeParamText(params.region);
  const tier = normalizeParamText(params.tier);
  const [state, setState] = useState<ItemDetailState>(() => ({
    data: null,
    loading: target !== '',
    error: null,
  }));
  const stateRef = useRef(state);
  stateRef.current = state;
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const targetRef = useRef(target);
  targetRef.current = target;
  const regionRef = useRef(region);
  regionRef.current = region;
  const tierRef = useRef(tier);
  tierRef.current = tier;
  const prefixRef = useRef(errorToastPrefix);
  prefixRef.current = errorToastPrefix;

  const commit = useCallback((next: ItemDetailState): void => {
    stateRef.current = next;
    setState(next);
  }, []);

  const start = useCallback(
    (
      wanted: string,
      wantedRegion: string | undefined,
      wantedTier: string | undefined,
    ): Promise<void> => {
      const seq = ++seqRef.current;
      commit({ data: null, loading: true, error: null });
      let request: Promise<ItemDetailResponse>;
      try {
        request = Promise.resolve(apiItemDetail(wanted, buildParams(wantedRegion, wantedTier)));
      } catch (err) {
        request = Promise.reject(err);
      }
      return request.then(
        (res) => {
          if (!mountedRef.current || seq !== seqRef.current) return;
          commit({ data: res, loading: false, error: null });
        },
        (err: unknown) => {
          if (!mountedRef.current || seq !== seqRef.current) return;
          const message = errorMessage(err);
          commit({ data: null, loading: false, error: message });
          const prefix = prefixRef.current;
          if (prefix) toast(prefix + message, 'error', DETAIL_ERROR_TOAST_MS);
        },
      );
    },
    [commit, toast],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      seqRef.current++;
    };
  }, []);

  useEffect(() => {
    seqRef.current++;
    if (!target) {
      commit({ data: null, loading: false, error: null });
      return;
    }
    void start(target, region, tier);
  }, [target, region, tier, start, commit]);

  const reload = useCallback((): Promise<void> => {
    const wanted = targetRef.current;
    if (!wanted) return Promise.resolve();
    return start(wanted, regionRef.current, tierRef.current);
  }, [start]);

  return { data: state.data, loading: state.loading, error: state.error, reload };
}

export interface ItemDetailEntry {
  open: boolean;
  showAll: boolean;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  data: ItemDetailResponse | null;
}

export interface ItemDetailMapResult {
  entries: Readonly<Record<string, ItemDetailEntry>>;
  toggle: (key: string) => void;
  toggleMore: (key: string) => void;
  retry: (key: string) => void;
  getEntry: (key: string) => ItemDetailEntry | null;
}

function createEntry(): ItemDetailEntry {
  return { open: false, showAll: false, loading: false, loaded: false, error: null, data: null };
}

function normalizeKey(raw: string): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

export function useItemDetailMap(region: string, tier: string): ItemDetailMapResult {
  const [entries, setEntries] = useState<Record<string, ItemDetailEntry>>({});
  const entriesRef = useRef<Record<string, ItemDetailEntry>>({});
  const seqRef = useRef<Record<string, number>>({});
  const mountedRef = useRef(true);
  const regionRef = useRef(normalizeParamText(region));
  regionRef.current = normalizeParamText(region);
  const tierRef = useRef(normalizeParamText(tier));
  tierRef.current = normalizeParamText(tier);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const apply = useCallback((next: Record<string, ItemDetailEntry>): void => {
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const patch = useCallback(
    (key: string, changes: Partial<ItemDetailEntry>): void => {
      const prev = entriesRef.current[key] ?? createEntry();
      apply({ ...entriesRef.current, [key]: { ...prev, ...changes } });
    },
    [apply],
  );

  const load = useCallback(
    (key: string): void => {
      const seq = (seqRef.current[key] ?? 0) + 1;
      seqRef.current[key] = seq;
      patch(key, { loading: true, error: null });
      let request: Promise<ItemDetailResponse>;
      try {
        request = Promise.resolve(
          apiItemDetail(key, buildParams(regionRef.current, tierRef.current)),
        );
      } catch (err) {
        request = Promise.reject(err);
      }
      void request.then(
        (res) => {
          if (!mountedRef.current || seqRef.current[key] !== seq) return;
          patch(key, { loading: false, loaded: true, error: null, data: res });
        },
        (err: unknown) => {
          if (!mountedRef.current || seqRef.current[key] !== seq) return;
          patch(key, { loading: false, loaded: false, error: errorMessage(err), data: null });
        },
      );
    },
    [patch],
  );

  const toggle = useCallback(
    (rawKey: string): void => {
      const key = normalizeKey(rawKey);
      if (!key) return;
      const prev = entriesRef.current[key] ?? createEntry();
      const open = !prev.open;
      patch(key, { open });
      if (open && !prev.loaded && !prev.loading) load(key);
    },
    [load, patch],
  );

  const toggleMore = useCallback(
    (rawKey: string): void => {
      const key = normalizeKey(rawKey);
      if (!key) return;
      const prev = entriesRef.current[key] ?? createEntry();
      patch(key, { showAll: !prev.showAll });
    },
    [patch],
  );

  const retry = useCallback(
    (rawKey: string): void => {
      const key = normalizeKey(rawKey);
      if (!key) return;
      if (!entriesRef.current[key]) patch(key, {});
      load(key);
    },
    [load, patch],
  );

  const getEntry = useCallback(
    (rawKey: string): ItemDetailEntry | null => {
      const key = normalizeKey(rawKey);
      if (!key) return null;
      return entries[key] ?? null;
    },
    [entries],
  );

  return { entries, toggle, toggleMore, retry, getEntry };
}
