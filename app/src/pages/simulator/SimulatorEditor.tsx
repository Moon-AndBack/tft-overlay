import { useCallback, useState } from 'react';
import type { Champion, Item } from '../../types';
import '../../styles/pages/simulator.css';
import { useSimulatorPage } from './useSimulatorPage';
import { SimulatorBoard } from './SimulatorBoard';
import { PlanBar } from './PlanBar';
import { PickerPanel } from './PickerPanel';
import { SimulatorSynergies } from './SimulatorSynergies';

export interface SimulatorEditorProps {
  initialPlanId?: string | null;
  initialCompImport?: { comp?: unknown; positioning?: unknown; name?: string } | null;
  onSaved?: () => void;
}

/** 可嵌入的阵容编辑器（不含页面壳/滚动/状态注册），供收藏页等宿主复用。 */
export function SimulatorEditor({ initialPlanId = null, initialCompImport = null, onSaved }: SimulatorEditorProps) {
  const model = useSimulatorPage({ embedded: true, initialPlanId, initialCompImport, onSaved });
  const [poolDrag, setPoolDrag] = useState<{ cell: number | null; kind: 'champion' | 'item' } | null>(null);

  const handleDropChampionToCell = useCallback((cellIndex: number, champ: Champion) => {
    model.placeChampionAtCell(champ, cellIndex);
    setPoolDrag(null);
  }, [model]);

  const handleDropItemToCell = useCallback((cellIndex: number, item: Item) => {
    model.addItemToCell(cellIndex, item.key);
    setPoolDrag(null);
  }, [model]);

  const handlePoolDragOverCell = useCallback((cellIndex: number | null, kind: 'champion' | 'item') => {
    setPoolDrag(cellIndex === null ? null : { cell: cellIndex, kind });
  }, []);

  return (
    <div className="sim-embedded">
      <PlanBar
        name={model.state.name}
        onNameChange={model.setName}
        busy={model.planBusy}
        onSave={() => void model.savePlan('current')}
      />

      <div className="sim-board-section">
        <div className="sim-board-toolbar">
          <span className="sim-field-label">棋盘站位（7×4）</span>
          <span className="muted">拖动换位/移入 · 右键升星 · 右上角 × 删除</span>
        </div>
        <SimulatorSynergies synergies={model.synergies} />
        <SimulatorBoard
          board={model.state.board}
          selectedCell={model.selectedCell}
          onCellClick={model.onCellClick}
          onDropToCell={model.onDropToCell}
          onRemoveItem={model.removeItem}
          onRemoveUnit={model.removeUnitAtCell}
          onDropItem={model.addItemToCell}
          onCycleStar={model.cycleStar}
          externalDragOver={poolDrag?.kind === 'champion' ? poolDrag.cell : null}
          externalItemDragOver={poolDrag?.kind === 'item' ? poolDrag.cell : null}
        />
      </div>

      <PickerPanel
        pickerTab={model.pickerTab}
        onPickerTabChange={model.setPickerTab}
        championSearch={model.championSearch}
        onChampionSearchChange={model.setChampionSearch}
        filteredChampions={model.filteredChampions}
        totalChampionsCount={model.champions.length}
        championCosts={model.championCosts}
        onToggleChampionCost={model.onToggleChampionCost}
        champsLoading={model.champsLoading}
        champsError={model.champsError}
        onRetryChamps={() => void model.refresh()}
        filteredItems={model.filteredItems}
        totalItemsCount={model.items.length}
        itemCategories={model.itemCategories}
        onToggleItemCategory={model.onToggleItemCategory}
        itemsLoading={model.itemsLoading}
        itemsError={model.itemsError}
        onRetryItems={() => void model.refresh()}
        onPlaceChampion={model.placeChampion}
        onAddItem={model.addItemToSelected}
        onDropChampionToCell={handleDropChampionToCell}
        onDropItemToCell={handleDropItemToCell}
        onDragOverCell={handlePoolDragOverCell}
      />
    </div>
  );
}
