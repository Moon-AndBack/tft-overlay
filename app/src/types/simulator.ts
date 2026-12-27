/**
 * 阵容模拟方案（后端 simulator_plan_* 命令契约类型，字段 camelCase）。
 */

/** 模拟方案记录：payload 为前端自定义结构，后端透传存储。 */
export interface SimulatorPlanRecord {
  id: string;
  name: string;
  payload: unknown;
  updatedAt: string;
}

/** 保存方案入参：无 id 时新建，有 id 时更新。 */
export interface SimulatorPlanSaveInput {
  id?: string;
  name: string;
  payload: unknown;
}

/** 重命名方案入参。 */
export interface SimulatorPlanRenameInput {
  id: string;
  name: string;
}

/** 删除方案入参。 */
export interface SimulatorPlanDeleteInput {
  id: string;
}
