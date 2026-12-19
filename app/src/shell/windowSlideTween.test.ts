import { afterEach, describe, expect, it, vi } from 'vitest';
import { windowOuterPosition, windowSetPosition } from '../api';
import {
  SLIDE_MIN_FRAME_INTERVAL_MS,
  easeOutCubic,
  prefersReducedMotion,
  slideWindowY,
} from './windowSlideTween';

vi.mock('../api', () => ({
  windowOuterPosition: vi.fn(),
  windowSetPosition: vi.fn(),
}));

const outerPositionMock = vi.mocked(windowOuterPosition);
const setPositionMock = vi.mocked(windowSetPosition);

async function microFlush(times = 4): Promise<void> {
  for (let i = 0; i < times; i += 1) await Promise.resolve();
}

/** 可控 rAF 调度器：手动推进时钟并执行当前排队的一帧。 */
function createFrameDriver() {
  let clock = 0;
  let nextId = 1;
  const pending = new Map<number, FrameRequestCallback>();
  const requestFrame = vi.fn((cb: FrameRequestCallback) => {
    const id = nextId;
    nextId += 1;
    pending.set(id, cb);
    return id;
  });
  const cancelFrame = vi.fn((id: number) => {
    pending.delete(id);
  });
  const now = (): number => clock;
  const runFrame = async (deltaMs = 0): Promise<void> => {
    clock += deltaMs;
    const batch = [...pending.values()];
    pending.clear();
    for (const cb of batch) cb(clock);
    await microFlush();
  };
  const pendingCount = (): number => pending.size;
  return { requestFrame, cancelFrame, now, runFrame, pendingCount };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('easeOutCubic', () => {
  it('端点为 0/1，中间缓出，越界输入被钳制', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875);
    expect(easeOutCubic(-2)).toBe(0);
    expect(easeOutCubic(5)).toBe(1);
  });
});

describe('prefersReducedMotion', () => {
  it('matchMedia 缺失返回 false；matches 为 true 返回 true；抛错返回 false', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);

    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    expect(prefersReducedMotion()).toBe(true);

    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    expect(prefersReducedMotion()).toBe(false);

    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => {
        throw new Error('boom');
      }),
    );
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('slideWindowY 一步到位路径', () => {
  it('reducedMotion 为 true 时只调用一次 setPosition 精确落位，不请求帧', async () => {
    const setPosition = vi.fn(async () => {});
    const driver = createFrameDriver();
    const outcome = await slideWindowY(-760.4, -0.2, 160, {
      x: 10.6,
      setPosition,
      requestFrame: driver.requestFrame,
      cancelFrame: driver.cancelFrame,
      now: driver.now,
      reducedMotion: true,
    });
    expect(outcome).toBe('completed');
    expect(setPosition).toHaveBeenCalledTimes(1);
    expect(setPosition).toHaveBeenCalledWith(11, 0);
    expect(driver.requestFrame).not.toHaveBeenCalled();
  });

  it('duration ≤ 0 或起止同像素时一步到位', async () => {
    const setPosition = vi.fn(async () => {});
    const driver = createFrameDriver();
    await expect(
      slideWindowY(0, 0, 160, {
        x: 1,
        setPosition,
        requestFrame: driver.requestFrame,
        reducedMotion: false,
      }),
    ).resolves.toBe('completed');
    await expect(
      slideWindowY(-760, 0, 0, {
        x: 1,
        setPosition,
        requestFrame: driver.requestFrame,
        reducedMotion: false,
      }),
    ).resolves.toBe('completed');
    expect(setPosition).toHaveBeenCalledTimes(2);
    expect(driver.requestFrame).not.toHaveBeenCalled();
  });

  it('x 缺省时读取当前外框位置；读取失败返回 failed', async () => {
    const setPosition = vi.fn(async () => {});
    outerPositionMock.mockResolvedValueOnce({ x: 5, y: -760 });
    await expect(
      slideWindowY(-760, 0, 0, { setPosition, reducedMotion: false }),
    ).resolves.toBe('completed');
    expect(setPosition).toHaveBeenCalledWith(5, 0);

    outerPositionMock.mockResolvedValueOnce(null);
    await expect(
      slideWindowY(-760, 0, 0, { setPosition, reducedMotion: false }),
    ).resolves.toBe('failed');
    expect(setPosition).toHaveBeenCalledTimes(1);
  });

  it('默认使用 api 的 windowSetPosition；坐标非有限返回 failed', async () => {
    setPositionMock.mockResolvedValueOnce(undefined);
    await expect(
      slideWindowY(-760, 0, 160, { x: 3.2, reducedMotion: true }),
    ).resolves.toBe('completed');
    expect(setPositionMock).toHaveBeenCalledWith(3, 0);

    const setPosition = vi.fn(async () => {});
    await expect(
      slideWindowY(Number.NaN, 0, 160, { x: 0, setPosition, reducedMotion: true }),
    ).resolves.toBe('failed');
    await expect(
      slideWindowY(0, Number.POSITIVE_INFINITY, 160, { x: 0, setPosition, reducedMotion: true }),
    ).resolves.toBe('failed');
    expect(setPosition).not.toHaveBeenCalled();
  });
});

describe('slideWindowY rAF 补间', () => {
  it('ease-out 时间插值、x 保持不变、末帧精确落到 toY', async () => {
    const driver = createFrameDriver();
    const setPosition = vi.fn(async () => {});
    const promise = slideWindowY(-760, 0, 160, {
      x: 12.4,
      setPosition,
      requestFrame: driver.requestFrame,
      cancelFrame: driver.cancelFrame,
      now: driver.now,
      reducedMotion: false,
    });
    expect(driver.requestFrame).toHaveBeenCalledTimes(1);

    await driver.runFrame(0); // t=0 → fromY
    await driver.runFrame(80); // t=0.5 → ease 0.875 → -95
    await driver.runFrame(80); // t=1 → 末帧精确 0
    await expect(promise).resolves.toBe('completed');

    expect(setPosition.mock.calls).toEqual([
      [12, -760],
      [12, -95],
      [12, 0],
    ]);
    expect(driver.pendingCount()).toBe(0);
  });

  it('最小间隔节流：小于 8ms 的帧跳过移动，达到间隔后才 setPosition', async () => {
    const driver = createFrameDriver();
    const setPosition = vi.fn(async () => {});
    const promise = slideWindowY(-760, 0, 160, {
      x: 0,
      setPosition,
      requestFrame: driver.requestFrame,
      cancelFrame: driver.cancelFrame,
      now: driver.now,
      reducedMotion: false,
    });
    expect(SLIDE_MIN_FRAME_INTERVAL_MS).toBe(8);

    await driver.runFrame(0); // 首帧移动
    expect(setPosition).toHaveBeenCalledTimes(1);
    await driver.runFrame(6); // 距上次 6ms < 8 → 跳过
    expect(setPosition).toHaveBeenCalledTimes(1);
    await driver.runFrame(6); // 距上次 12ms ≥ 8 → 移动
    expect(setPosition).toHaveBeenCalledTimes(2);
    await driver.runFrame(5); // 距上次 5ms < 8 → 跳过
    expect(setPosition).toHaveBeenCalledTimes(2);
    await driver.runFrame(3); // 距上次 8ms → 移动
    expect(setPosition).toHaveBeenCalledTimes(3);
    await driver.runFrame(300); // 末帧不被节流跳过，精确落到 0
    await expect(promise).resolves.toBe('completed');
    expect(setPosition).toHaveBeenCalledTimes(4);
    expect(setPosition).toHaveBeenLastCalledWith(0, 0);
  });

  it('串行 await setPosition：上一帧未完成不请求下一帧', async () => {
    const driver = createFrameDriver();
    const resolvers: Array<() => void> = [];
    const setPosition = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const promise = slideWindowY(-760, 0, 160, {
      x: 7,
      setPosition,
      requestFrame: driver.requestFrame,
      cancelFrame: driver.cancelFrame,
      now: driver.now,
      reducedMotion: false,
    });

    await driver.runFrame(0);
    expect(setPosition).toHaveBeenCalledTimes(1);
    expect(driver.requestFrame).toHaveBeenCalledTimes(1);
    expect(driver.pendingCount()).toBe(0);

    resolvers[0]?.();
    await microFlush();
    expect(driver.requestFrame).toHaveBeenCalledTimes(2);

    await driver.runFrame(160);
    expect(setPosition).toHaveBeenCalledTimes(2);
    expect(setPosition).toHaveBeenLastCalledWith(7, 0);
    resolvers[1]?.();
    await expect(promise).resolves.toBe('completed');
    expect(driver.requestFrame).toHaveBeenCalledTimes(2);
  });

  it('setPosition 失败（reject 或同步 throw）返回 failed 并停止后续帧', async () => {
    const driver = createFrameDriver();
    const rejecting = vi.fn(async () => {
      throw new Error('移动失败');
    });
    const p1 = slideWindowY(-760, 0, 160, {
      x: 0,
      setPosition: rejecting,
      requestFrame: driver.requestFrame,
      cancelFrame: driver.cancelFrame,
      now: driver.now,
      reducedMotion: false,
    });
    await driver.runFrame(0);
    await expect(p1).resolves.toBe('failed');
    expect(driver.requestFrame).toHaveBeenCalledTimes(1);
    expect(driver.pendingCount()).toBe(0);

    const driver2 = createFrameDriver();
    const throwing = vi.fn((): Promise<void> => {
      throw new Error('同步异常');
    });
    const p2 = slideWindowY(-760, 0, 160, {
      x: 0,
      setPosition: throwing,
      requestFrame: driver2.requestFrame,
      cancelFrame: driver2.cancelFrame,
      now: driver2.now,
      reducedMotion: false,
    });
    await driver2.runFrame(0);
    await expect(p2).resolves.toBe('failed');
    expect(driver2.requestFrame).toHaveBeenCalledTimes(1);
  });
});

describe('slideWindowY 取消', () => {
  it('动画中 abort 立即返回 cancelled、取消已排队帧且不再移动', async () => {
    const driver = createFrameDriver();
    const setPosition = vi.fn(async () => {});
    const controller = new AbortController();
    const promise = slideWindowY(-760, 0, 160, {
      x: 0,
      signal: controller.signal,
      setPosition,
      requestFrame: driver.requestFrame,
      cancelFrame: driver.cancelFrame,
      now: driver.now,
      reducedMotion: false,
    });

    await driver.runFrame(0);
    expect(setPosition).toHaveBeenCalledTimes(1);
    controller.abort();
    await expect(promise).resolves.toBe('cancelled');
    expect(driver.cancelFrame).toHaveBeenCalled();
    expect(driver.pendingCount()).toBe(0);

    await driver.runFrame(80);
    expect(setPosition).toHaveBeenCalledTimes(1);
  });

  it('已 abort 的 signal 直接返回 cancelled，不请求帧也不移动', async () => {
    const driver = createFrameDriver();
    const setPosition = vi.fn(async () => {});
    const controller = new AbortController();
    controller.abort();
    const outcome = await slideWindowY(-760, 0, 160, {
      x: 0,
      signal: controller.signal,
      setPosition,
      requestFrame: driver.requestFrame,
      cancelFrame: driver.cancelFrame,
      now: driver.now,
      reducedMotion: false,
    });
    expect(outcome).toBe('cancelled');
    expect(driver.requestFrame).not.toHaveBeenCalled();
    expect(setPosition).not.toHaveBeenCalled();
  });
});
