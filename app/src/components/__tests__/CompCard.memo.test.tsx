import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompCard } from '../data/CompCard';
import { makeComp } from './fixtures';

// 用子组件渲染次数作为 CompCard 是否重渲染的探针（子组件只在卡片真正渲染时执行）。
const probe = vi.hoisted(() => ({ renders: 0 }));

vi.mock('../data/TierBadge', () => ({
  TierBadge: () => {
    probe.renders += 1;
    return null;
  },
}));

const noop = (): void => undefined;
const COMP = makeComp({ name: '记忆化阵容' });

function Harness({ favorite, revision = 0 }: { favorite: boolean; revision?: number }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        无关更新 {tick}
      </button>
      <CompCard
        comp={COMP}
        isFavorite={favorite}
        inCompare={false}
        onOpen={noop}
        onToggleFavorite={noop}
        onToggleCompare={noop}
        dataRevision={revision}
      />
    </div>
  );
}

describe('CompCard memo', () => {
  beforeEach(() => {
    probe.renders = 0;
  });

  it('父级无关状态更新时不重渲染，props 变化时正常重渲染', () => {
    const { rerender } = render(<Harness favorite={false} />);
    expect(probe.renders).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /无关更新/ }));
    expect(probe.renders).toBe(1);

    rerender(<Harness favorite />);
    expect(probe.renders).toBe(2);

    // 英雄缓存版本变化时必须重渲染（技能 tooltip 依赖 dataCache）。
    rerender(<Harness favorite revision={1} />);
    expect(probe.renders).toBe(3);
  });

  it('相同 props 的重复渲染不触发卡片重渲染', () => {
    const { rerender } = render(<Harness favorite={false} />);
    expect(probe.renders).toBe(1);
    rerender(<Harness favorite={false} />);
    expect(probe.renders).toBe(1);
  });
});
