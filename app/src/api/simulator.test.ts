import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { SimulatorPlanRecord } from '../types';
import {
  simulatorPlanDelete,
  simulatorPlanList,
  simulatorPlanRename,
  simulatorPlanSave,
} from './simulator';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const invokeMock = vi.mocked(tauriInvoke);

const sampleRecord: SimulatorPlanRecord = {
  id: 'plan-1',
  name: '方案1',
  payload: { board: [] },
  updatedAt: '2026-12-21T00:00:00Z',
};

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue([sampleRecord]);
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
});

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('simulator plan api', () => {
  it('simulatorPlanList 调用 simulator_plan_list', async () => {
    await expect(simulatorPlanList()).resolves.toEqual([sampleRecord]);
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenLastCalledWith('simulator_plan_list');
  });

  it('simulatorPlanSave 传递 trim 后的 name/id/payload', async () => {
    const payload = { units: [{ id: 'A' }] };
    await simulatorPlanSave({ id: '  plan-1  ', name: '  我的方案  ', payload });
    expect(invokeMock).toHaveBeenLastCalledWith('simulator_plan_save', {
      name: '我的方案',
      payload,
      id: 'plan-1',
    });
  });

  it('simulatorPlanSave 无 id 时不传 id', async () => {
    const payload = { units: [] };
    await simulatorPlanSave({ name: '新方案', payload });
    expect(invokeMock).toHaveBeenLastCalledWith('simulator_plan_save', {
      name: '新方案',
      payload,
    });
  });

  it('simulatorPlanSave 空 name 抛 BAD_ARGS', async () => {
    await expect(simulatorPlanSave({ name: '   ', payload: {} })).rejects.toMatchObject({
      name: 'TftApiError',
      code: 'BAD_ARGS',
      command: 'simulator_plan_save',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('simulatorPlanSave 空 id（显式传入）抛 BAD_ARGS', async () => {
    await expect(simulatorPlanSave({ id: '  ', name: '方案', payload: {} })).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'simulator_plan_save',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('simulatorPlanRename 传递 trim 后的 id/name', async () => {
    await simulatorPlanRename({ id: ' plan-1 ', name: ' 新名字 ' });
    expect(invokeMock).toHaveBeenLastCalledWith('simulator_plan_rename', {
      id: 'plan-1',
      name: '新名字',
    });
  });

  it('simulatorPlanRename 空参数抛 BAD_ARGS', async () => {
    await expect(simulatorPlanRename({ id: '', name: 'x' })).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'simulator_plan_rename',
    });
    await expect(simulatorPlanRename({ id: 'plan-1', name: '' })).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'simulator_plan_rename',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('simulatorPlanDelete 传递 trim 后的 id', async () => {
    await simulatorPlanDelete({ id: ' plan-1 ' });
    expect(invokeMock).toHaveBeenLastCalledWith('simulator_plan_delete', { id: 'plan-1' });
  });

  it('simulatorPlanDelete 空 id 抛 BAD_ARGS', async () => {
    await expect(simulatorPlanDelete({ id: '   ' })).rejects.toMatchObject({
      code: 'BAD_ARGS',
      command: 'simulator_plan_delete',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });
});

describe('simulator plan api (NO_TAURI)', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  it('无运行时时 list 抛 NO_TAURI', async () => {
    await expect(simulatorPlanList()).rejects.toMatchObject({
      name: 'TftApiError',
      code: 'NO_TAURI',
      command: 'simulator_plan_list',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });
});
