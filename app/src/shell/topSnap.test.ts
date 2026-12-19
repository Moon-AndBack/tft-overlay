import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentMonitorWorkArea, windowOuterPosition } from '../api';
import { isEditableTarget, isTopEdgeSnapped, isWindowSnappedToTop, TOP_SNAP_TOLERANCE } from './topSnap';

vi.mock('../api', () => ({
  windowOuterPosition: vi.fn(),
  currentMonitorWorkArea: vi.fn(),
}));

const outerPositionMock = vi.mocked(windowOuterPosition);
const workAreaMock = vi.mocked(currentMonitorWorkArea);

beforeEach(() => {
  vi.resetAllMocks();
});

describe('isTopEdgeSnapped', () => {
  it('精确贴顶与 1px 容差内为 true，超出容差为 false', () => {
    expect(TOP_SNAP_TOLERANCE).toBe(1);
    expect(isTopEdgeSnapped(0, 0)).toBe(true);
    expect(isTopEdgeSnapped(1, 0)).toBe(true);
    expect(isTopEdgeSnapped(-1, 0)).toBe(true);
    expect(isTopEdgeSnapped(2, 0)).toBe(false);
    expect(isTopEdgeSnapped(-2, 0)).toBe(false);
  });

  it('非有限数一律为 false', () => {
    expect(isTopEdgeSnapped(Number.NaN, 0)).toBe(false);
    expect(isTopEdgeSnapped(0, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('isWindowSnappedToTop', () => {
  it('窗口顶边与所在显示器工作区顶部一致时为 true（工作区坐标可含偏移）', async () => {
    outerPositionMock.mockResolvedValue({ x: -1920, y: 40 });
    workAreaMock.mockResolvedValue({ x: -1920, y: 40, width: 1920, height: 1040 });
    await expect(isWindowSnappedToTop()).resolves.toBe(true);
  });

  it('窗口不在顶部时为 false', async () => {
    outerPositionMock.mockResolvedValue({ x: 0, y: 120 });
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    await expect(isWindowSnappedToTop()).resolves.toBe(false);
  });

  it('位置或工作区读取失败（null）时为 false', async () => {
    outerPositionMock.mockResolvedValue(null);
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    await expect(isWindowSnappedToTop()).resolves.toBe(false);

    outerPositionMock.mockResolvedValue({ x: 0, y: 0 });
    workAreaMock.mockResolvedValue(null);
    await expect(isWindowSnappedToTop()).resolves.toBe(false);
  });

  it('查询抛错时返回 false 而不是 reject（不产生未处理的 Promise rejection）', async () => {
    outerPositionMock.mockRejectedValueOnce(new Error('查询失败'));
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    await expect(isWindowSnappedToTop()).resolves.toBe(false);
  });
});

describe('isEditableTarget', () => {
  it('input / textarea / select 为 true', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true);
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    expect(isEditableTarget(document.createElement('select'))).toBe(true);
  });

  it('contenteditable（"" / "true" / "plaintext-only"）元素及其后代为 true', () => {
    const trueEl = document.createElement('div');
    trueEl.setAttribute('contenteditable', 'true');
    const child = document.createElement('span');
    trueEl.appendChild(child);
    expect(isEditableTarget(trueEl)).toBe(true);
    expect(isEditableTarget(child)).toBe(true);

    const emptyEl = document.createElement('div');
    emptyEl.setAttribute('contenteditable', '');
    expect(isEditableTarget(emptyEl)).toBe(true);

    const plainEl = document.createElement('div');
    plainEl.setAttribute('contenteditable', 'plaintext-only');
    expect(isEditableTarget(plainEl)).toBe(true);
  });

  it('contenteditable="false"（含 true 子树内的 false）与普通元素、null 为 false', () => {
    const locked = document.createElement('div');
    locked.setAttribute('contenteditable', 'false');
    expect(isEditableTarget(locked)).toBe(false);

    const outer = document.createElement('div');
    outer.setAttribute('contenteditable', 'true');
    const inner = document.createElement('span');
    inner.setAttribute('contenteditable', 'false');
    outer.appendChild(inner);
    expect(isEditableTarget(inner)).toBe(false);

    expect(isEditableTarget(document.createElement('button'))).toBe(false);
    expect(isEditableTarget(document.body)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
