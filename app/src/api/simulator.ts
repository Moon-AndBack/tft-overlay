/**
 * 阵容模拟方案命令封装（simulator_plan_*）。
 * 参数校验：id/name 必须为非空字符串（trim 后），否则抛 BAD_ARGS。
 */
import type {
  SimulatorPlanDeleteInput,
  SimulatorPlanRecord,
  SimulatorPlanRenameInput,
  SimulatorPlanSaveInput,
} from '../types';
import { invoke } from './client';
import { TftApiError } from './errors';

function requireTrimmed(value: unknown, field: string, command: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) {
    throw new TftApiError(`缺少必填参数 ${field}`, { code: 'BAD_ARGS', command });
  }
  return text;
}

function optionalTrimmedId(value: unknown, command: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  return requireTrimmed(value, 'id', command);
}

/** 方案列表：simulator_plan_list -> SimulatorPlanRecord[] */
export function simulatorPlanList(): Promise<SimulatorPlanRecord[]> {
  return invoke<SimulatorPlanRecord[]>('simulator_plan_list');
}

/** 保存方案：simulator_plan_save { id?, name, payload } -> SimulatorPlanRecord[] */
export async function simulatorPlanSave(
  input: SimulatorPlanSaveInput,
): Promise<SimulatorPlanRecord[]> {
  const command = 'simulator_plan_save';
  const name = requireTrimmed(input?.name, 'name', command);
  const id = optionalTrimmedId(input?.id, command);
  const payload = input?.payload;
  const args: Record<string, unknown> = { name, payload };
  if (id !== undefined) args.id = id;
  return invoke<SimulatorPlanRecord[]>(command, args);
}

/** 重命名方案：simulator_plan_rename { id, name } -> SimulatorPlanRecord[] */
export async function simulatorPlanRename(
  input: SimulatorPlanRenameInput,
): Promise<SimulatorPlanRecord[]> {
  const command = 'simulator_plan_rename';
  const id = requireTrimmed(input?.id, 'id', command);
  const name = requireTrimmed(input?.name, 'name', command);
  return invoke<SimulatorPlanRecord[]>(command, { id, name });
}

/** 删除方案：simulator_plan_delete { id } -> SimulatorPlanRecord[] */
export async function simulatorPlanDelete(
  input: SimulatorPlanDeleteInput,
): Promise<SimulatorPlanRecord[]> {
  const command = 'simulator_plan_delete';
  const id = requireTrimmed(input?.id, 'id', command);
  return invoke<SimulatorPlanRecord[]>(command, { id });
}
