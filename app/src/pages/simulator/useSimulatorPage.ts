/**
 * 模拟页状态：棋盘/选中/方案 CRUD / 从路由参数导入阵容。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Champion, Item, SimulatorPlanRecord } from '../../types';
import type { PageParams } from '../../shell/nav';
import { simulatorPlanDelete, simulatorPlanList, simulatorPlanRename, simulatorPlanSave } from '../../api';
import { errorMessage } from '../../api/errors';
import { asArray, asText } from '../../lib/format';
import { useChampionsQuery, useCompsQuery, useItemsGuideQuery } from '../../state/query/opggQueries';
import { useToast } from '../../state/toast/ToastProvider';
import { useShell } from '../../state/shell/ShellProvider';
import { resolveFilters } from '../../lib/filters';
import { buildTraitMetaIndex, computeBoardSynergies } from './synergy';
import {
  addItemToUnit,
  boardUnitCount,
  createEmptyBoard,
  createEmptyState,
  createSimItem,
  createSimUnit,
  cycleUnitStar,
  filterChampionsByCost,
  filterItemsByCategory,
  importFromComp,
  MAX_ITEMS,
  moveOrSwap,
  parseState,
  placeUnit,
  removeItemFromUnit,
  removeUnit,
  resolvePlanById,
  serializeState,
  toggleCostFilter,
  toggleItemFilter,
} from './logic';
import type { ItemFilterCategory, SimBoard, SimItem, SimState, SimUnit } from './logic';

export type PickerTab = 'champions' | 'items';

function readSimParams(
  params: PageParams,
): { source: 'comp' | 'blank' | 'plan'; comp?: unknown; positioning?: unknown; name?: string; planId?: string } | null {
  const raw = (params as unknown as { simulator?: unknown }).simulator;
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const source = rec.source === 'comp' ? 'comp' : rec.source === 'blank' ? 'blank' : rec.source === 'plan' ? 'plan' : null;
  if (!source) return null;
  const name = typeof rec.name === 'string' ? rec.name : undefined;
  const planId = typeof rec.planId === 'string' ? rec.planId : undefined;
  return { source, comp: rec.comp, positioning: rec.positioning, name, planId };
}

function buildInitial(params: PageParams): { state: SimState; fromComp: boolean } {
  const sim = readSimParams(params);
  if (sim?.source === 'comp') {
    const board = importFromComp(sim.comp, sim.positioning);
    const name = asText(sim.name).trim() || asText((sim.comp as { name?: unknown } | undefined)?.name).trim() || '阵容模拟';
    return { state: { name, board: boardUnitCount(board) > 0 ? board : createEmptyBoard() }, fromComp: true };
  }
  return { state: createEmptyState('新方案'), fromComp: false };
}

function buildInitialFromCompImport(
  input: { comp?: unknown; positioning?: unknown; name?: string } | null | undefined,
): { state: SimState; fromComp: boolean } {
  if (!input || !input.comp) return { state: createEmptyState('新方案'), fromComp: false };
  const board = importFromComp(input.comp, input.positioning);
  const name = asText(input.name).trim() || asText((input.comp as { name?: unknown } | undefined)?.name).trim() || '阵容模拟';
  return { state: { name, board: boardUnitCount(board) > 0 ? board : createEmptyBoard() }, fromComp: true };
}

export interface SimulatorPageOptions {
  /** 嵌入模式：指定要加载的方案 id；null/空串表示新建空白。 */
  initialPlanId?: string | null;
  /** 嵌入模式：从阵容详情导入（优先级高于 initialPlanId）。 */
  initialCompImport?: { comp?: unknown; positioning?: unknown; name?: string } | null;
  /** 嵌入模式：保存成功后回调（用于宿主刷新列表）。 */
  onSaved?: () => void;
  /** 为 true 时忽略路由 params 的 simulator 导入，仅按 options 初始化。 */
  embedded?: boolean;
}

export function useSimulatorPage(options?: SimulatorPageOptions) {
  const { params } = useShell();
  const toast = useToast();
  const embedded = options?.embedded === true;
  const onSavedRef = useRef<(() => void) | undefined>(options?.onSaved);
  onSavedRef.current = options?.onSaved;
  const initialCompImport = options?.initialCompImport ?? null;
  const initial = useMemo(() => {
    if (!embedded) return buildInitial(params);
    if (initialCompImport?.comp) return buildInitialFromCompImport(initialCompImport);
    return { state: createEmptyState('新方案'), fromComp: false };
  }, [embedded, params, initialCompImport]);

  const [state, setState] = useState<SimState>(initial.state);
  const [fromComp] = useState(initial.fromComp);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [pickerTab, setPickerTab] = useState<PickerTab>('champions');
  const [championSearch, setChampionSearch] = useState('');
  const [championCosts, setChampionCosts] = useState<number[]>([]);
  const [itemCategories, setItemCategories] = useState<ItemFilterCategory[]>([]);

  const [plans, setPlans] = useState<SimulatorPlanRecord[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const planSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const itemsQuery = useItemsGuideQuery();
  const champsQuery = useChampionsQuery();
  const compsQuery = useCompsQuery(resolveFilters({}));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadPlans = useCallback(async (opts?: { silent?: boolean }) => {
    const seq = ++planSeqRef.current;
    if (!opts?.silent) {
      setPlansLoading(true);
      setPlansError(null);
    }
    try {
      const list = await simulatorPlanList();
      if (!mountedRef.current || seq !== planSeqRef.current) return;
      setPlans(Array.isArray(list) ? list : []);
      setPlansError(null);
    } catch (err) {
      if (!mountedRef.current || seq !== planSeqRef.current) return;
      setPlansError(errorMessage(err));
    } finally {
      if (mountedRef.current && seq === planSeqRef.current) setPlansLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const hasCompImport = embedded && !!initialCompImport?.comp;
  const optionPlanId = embedded ? asText(options?.initialPlanId).trim() : '';
  const planParamId = useMemo(() => {
    if (embedded) return hasCompImport ? '' : optionPlanId;
    const sim = readSimParams(params);
    return sim?.source === 'plan' ? asText(sim.planId).trim() : '';
  }, [embedded, hasCompImport, optionPlanId, params]);
  const appliedPlanParamRef = useRef<string | null>(null);

  useEffect(() => {
    if (!planParamId) return;
    if (appliedPlanParamRef.current === planParamId) return;
    if (plansLoading) return;
    if (planSeqRef.current === 0) return;
    if (plansError) return;
    appliedPlanParamRef.current = planParamId;
    const plan = resolvePlanById(plans, planParamId);
    if (!plan) {
      toast('未找到该模拟方案', 'warn');
      return;
    }
    const parsed = parseState(plan.payload, plan.name);
    setState({ name: plan.name || parsed.name, board: parsed.board });
    setCurrentPlanId(plan.id);
    setSelectedCell(null);
  }, [planParamId, plans, plansLoading, plansError, toast]);

  const refresh = useCallback(async () => {
    await Promise.allSettled([loadPlans({ silent: true }), itemsQuery.refresh(), champsQuery.refresh(), compsQuery.refresh()]);
  }, [loadPlans, itemsQuery, champsQuery, compsQuery]);

  const champions: Champion[] = useMemo(() => asArray<Champion>(champsQuery.data?.champions), [champsQuery.data]);
  const filteredChampions = useMemo(() => {
    const q = championSearch.trim().toLowerCase();
    const byCost = filterChampionsByCost(champions, championCosts);
    if (!q) return byCost;
    return byCost.filter((c) => asText(c.name).toLowerCase().includes(q) || asText(c.key).toLowerCase().includes(q));
  }, [champions, championSearch, championCosts]);

  const items: Item[] = useMemo(() => {
    const data = itemsQuery.data;
    if (!data) return [];
    const all = [...asArray<Item>(data.items), ...asArray<Item>(data.components)];
    const seen = new Set<string>();
    const out: Item[] = [];
    for (const it of all) {
      const key = asText(it.key).trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(it);
    }
    return out;
  }, [itemsQuery.data]);
  const filteredItems = useMemo(() => filterItemsByCategory(items, itemCategories), [items, itemCategories]);
  const traitMeta = useMemo(() => buildTraitMetaIndex(asArray<unknown>(compsQuery.data?.comps)), [compsQuery.data]);
  const synergies = useMemo(() => computeBoardSynergies(state.board, champions, traitMeta), [state.board, champions, traitMeta]);

  const onToggleChampionCost = useCallback((raw: string) => {
    setChampionCosts((prev) => toggleCostFilter(prev, raw));
  }, []);

  const onToggleItemCategory = useCallback((raw: string) => {
    setItemCategories((prev) => toggleItemFilter(prev, raw));
  }, []);

  const setBoard = useCallback((updater: (prev: SimBoard) => SimBoard) => {
    setState((prev) => ({ ...prev, board: updater(prev.board) }));
  }, []);

  const setName = useCallback((name: string) => {
    setState((prev) => ({ ...prev, name }));
  }, []);

  const selectCell = useCallback((index: number | null) => {
    setSelectedCell(index);
  }, []);

  const clearToBlank = useCallback(() => {
    setState({ name: '新方案', board: createEmptyBoard() });
    setSelectedCell(null);
    setCurrentPlanId(null);
  }, []);

  const placeChampion = useCallback((champ: Champion) => {
    setState((prev) => {
      const board = prev.board;
      let target = selectedCell !== null && board.cells[selectedCell] === null ? selectedCell : -1;
      if (target < 0) target = board.cells.findIndex((c) => c === null);
      if (target < 0) {
        toast('棋盘已满，请先移除一个棋子', 'warn');
        return prev;
      }
      const unit: SimUnit = createSimUnit({
        key: champ.key,
        name: champ.name,
        imageUrl: champ.imageUrl,
        cost: champ.cost,
        star: 1,
        items: [],
      });
      return { ...prev, board: placeUnit(board, target, unit) };
    });
  }, [selectedCell, toast]);

  const placeChampionAtCell = useCallback((champ: Champion, cellIndex: number) => {
    setState((prev) => {
      const board = prev.board;
      if (cellIndex < 0 || cellIndex >= board.cells.length) return prev;
      if (board.cells[cellIndex] !== null) {
        toast('该格已有棋子，请拖到空格', 'warn');
        return prev;
      }
      const unit: SimUnit = createSimUnit({
        key: champ.key,
        name: champ.name,
        imageUrl: champ.imageUrl,
        cost: champ.cost,
        star: 1,
        items: [],
      });
      return { ...prev, board: placeUnit(board, cellIndex, unit) };
    });
    setSelectedCell(cellIndex);
  }, [toast]);

  const removeSelected = useCallback(() => {
    if (selectedCell === null) return;
    setBoard((b) => removeUnit(b, selectedCell));
    setSelectedCell(null);
  }, [selectedCell, setBoard]);

  const removeUnitAtCell = useCallback((cellIndex: number) => {
    setBoard((b) => removeUnit(b, cellIndex));
    setSelectedCell((prev) => (prev === cellIndex ? null : prev));
  }, [setBoard]);

  const onCellClick = useCallback((index: number) => {
    setSelectedCell((prev) => (prev === index ? null : index));
  }, []);

  const onDropToCell = useCallback((fromIndex: number, toIndex: number) => {
    setBoard((b) => moveOrSwap(b, fromIndex, toIndex));
    setSelectedCell(toIndex);
  }, [setBoard]);

  const cycleStar = useCallback((cellIndex: number) => {
    setBoard((b) => cycleUnitStar(b, cellIndex));
  }, [setBoard]);

  const addItemToSelected = useCallback((item: Item) => {
    const cell = selectedCell;
    if (cell === null) {
      toast('请先选择一个棋盘上的棋子', 'warn');
      return;
    }
    const simItem: SimItem = createSimItem({ key: item.key, name: item.name, imageUrl: item.imageUrl });
    setState((prev) => {
      const result = addItemToUnit(prev.board, cell, simItem);
      if (!result.ok) {
        if (result.reason === 'max_items') toast(`最多只能装备 ${MAX_ITEMS} 件`, 'warn');
        else if (result.reason === 'no_unit') toast('该格子没有棋子', 'warn');
        return prev;
      }
      return { ...prev, board: result.board };
    });
  }, [selectedCell, toast]);

  const removeItem = useCallback((cellIndex: number, slot: number) => {
    setBoard((b) => removeItemFromUnit(b, cellIndex, slot));
  }, [setBoard]);

  const addItemToCell = useCallback((cellIndex: number, itemKey: string) => {
    const item = items.find((it) => asText(it.key).trim() === itemKey);
    if (!item) return;
    const simItem: SimItem = createSimItem({ key: item.key, name: item.name, imageUrl: item.imageUrl });
    setState((prev) => {
      const result = addItemToUnit(prev.board, cellIndex, simItem);
      if (!result.ok) {
        if (result.reason === 'max_items') toast(`最多只能装备 ${MAX_ITEMS} 件`, 'warn');
        else if (result.reason === 'no_unit') toast('该格子没有棋子', 'warn');
        return prev;
      }
      return { ...prev, board: result.board };
    });
  }, [items, toast]);

  const applyPlans = useCallback((list: SimulatorPlanRecord[]) => {
    setPlans(Array.isArray(list) ? list : []);
  }, []);

  const savePlan = useCallback(async (mode: 'current' | 'new') => {
    const name = state.name.trim() || '未命名方案';
    const id = mode === 'current' && currentPlanId ? currentPlanId : undefined;
    setPlanBusy(true);
    try {
      const list = await simulatorPlanSave({ id, name, payload: serializeState({ ...state, name }) });
      if (!mountedRef.current) return;
      applyPlans(list);
      const nextList = Array.isArray(list) ? list : [];
      if (mode === 'new' || !id) {
        const newest = [...nextList].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
        if (newest) setCurrentPlanId(newest.id);
      } else {
        setCurrentPlanId(id);
      }
      toast('方案已保存', 'success');
      onSavedRef.current?.();
    } catch (err) {
      if (!mountedRef.current) return;
      toast('保存失败：' + errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setPlanBusy(false);
    }
  }, [state, currentPlanId, applyPlans, toast]);

  const loadPlan = useCallback((plan: SimulatorPlanRecord) => {
    const parsed = parseState(plan.payload, plan.name);
    setState({ name: plan.name || parsed.name, board: parsed.board });
    setCurrentPlanId(plan.id);
    setSelectedCell(null);
    toast(`已加载方案：${plan.name}`, 'success');
  }, [toast]);

  const renamePlan = useCallback(async (plan: SimulatorPlanRecord, nextName: string) => {
    const name = nextName.trim();
    if (!name) {
      toast('名称不能为空', 'warn');
      return;
    }
    setPlanBusy(true);
    try {
      const list = await simulatorPlanRename({ id: plan.id, name });
      if (!mountedRef.current) return;
      applyPlans(list);
      if (currentPlanId === plan.id) setState((prev) => ({ ...prev, name }));
      toast('已重命名', 'success');
    } catch (err) {
      if (!mountedRef.current) return;
      toast('重命名失败：' + errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setPlanBusy(false);
    }
  }, [applyPlans, currentPlanId, toast]);

  const deletePlan = useCallback(async (plan: SimulatorPlanRecord) => {
    setPlanBusy(true);
    try {
      const list = await simulatorPlanDelete({ id: plan.id });
      if (!mountedRef.current) return;
      applyPlans(list);
      if (currentPlanId === plan.id) setCurrentPlanId(null);
      toast('已删除方案', 'success');
    } catch (err) {
      if (!mountedRef.current) return;
      toast('删除失败：' + errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setPlanBusy(false);
    }
  }, [applyPlans, currentPlanId, toast]);

  return {
    state,
    setName,
    fromComp,
    selectedCell,
    selectCell,
    pickerTab,
    setPickerTab,
    championSearch,
    setChampionSearch,
    championCosts,
    onToggleChampionCost,
    itemCategories,
    onToggleItemCategory,
    champions,
    filteredChampions,
    items,
    filteredItems,
    synergies,
    itemsLoading: itemsQuery.loading,
    itemsError: itemsQuery.error,
    champsLoading: champsQuery.loading,
    champsError: champsQuery.error,
    plans,
    plansLoading,
    plansError,
    currentPlanId,
    planBusy,
    refresh,
    reloadPlans: loadPlans,
    clearToBlank,
    placeChampion,
    placeChampionAtCell,
    removeSelected,
    removeUnitAtCell,
    onCellClick,
    onDropToCell,
    cycleStar,
    addItemToSelected,
    addItemToCell,
    removeItem,
    savePlan,
    loadPlan,
    renamePlan,
    deletePlan,
  };
}

export type SimulatorPageModel = ReturnType<typeof useSimulatorPage>;

