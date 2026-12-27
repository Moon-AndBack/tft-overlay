import { Button } from '../../components/ui';

interface Props {
  name: string;
  onNameChange: (name: string) => void;
  busy: boolean;
  onSave: () => void;
}

export function PlanBar({ name, onNameChange, busy, onSave }: Props) {
  return (
    <div className="sim-planbar" aria-label="方案管理">
      <div className="sim-planbar-row">
        <label className="sim-field sim-field-grow">
          <span className="sim-field-label">阵容名称</span>
          <input
            className="sim-input"
            type="text"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="输入阵容名称"
            aria-label="阵容名称"
            maxLength={60}
          />
        </label>
        <div className="sim-planbar-actions">
          <Button variant="primary" size="sm" onClick={onSave} disabled={busy} title="保存方案（已有方案则更新，否则新建）">
            保存
          </Button>
        </div>
      </div>
    </div>
  );
}
