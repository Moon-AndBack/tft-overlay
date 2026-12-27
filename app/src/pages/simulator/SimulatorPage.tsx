import { useCallback, useState } from 'react';
import type { Champion, Item } from '../../types';
import type { PageParams } from '../../shell/nav';
import '../../styles/pages/simulator.css';
import type { StatusInput } from '../../lib/statusModel';
import { PageScroll } from '../../shell/PageScroll';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { useSimulatorPage } from './useSimulatorPage';
import { SimulatorBoard } from './SimulatorBoard';
import { PlanBar } from './PlanBar';
import { PickerPanel } from './PickerPanel';
import { SimulatorSynergies } from './SimulatorSynergies';

interface SimulatorPageProps {
  params: PageParams;
}

export function SimulatorPage(_props: SimulatorPageProps) {
  const model = useSimulatorPage();
  const [poolDrag, setPoolDrag] = useState<{ cell: number | null; kind: 'champion' | 'item' } | null>(null);

  const status: StatusInput = { loading: false, error: null, cache: null, meta: null, local: true, label: '阵容模拟' };
  usePageStatus(status);
  useRegisterRefresh(model.refresh);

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
    <div className="page simulator-page" aria-label="阵容模拟">
      <PageScroll>
        <div className="sim-header">
          <div>
            <h2 className="sim-title">阵容模拟</h2>
            <p className="sim-subtitle muted">
              长按拖动棋子可换位；点击可选中并放置装备；右键升星。
              {model.fromComp ? '（已从阵容导入）' : ''}
            </p>
          </div>
        </div>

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
      </PageScroll>
    </div>
  );
}
