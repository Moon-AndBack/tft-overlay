import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Augment } from '../../../types';
import { AugmentCard } from '../AugmentCard';

// SafeImg 是卡片的固定子节点：统计它的渲染次数即可判断卡片是否真正重渲染。
const probe = vi.hoisted(() => ({ renders: 0 }));

vi.mock('../../../components/ui/SafeImg', () => ({
  SafeImg: () => {
    probe.renders += 1;
    return null;
  },
}));

function makeAugment(key: string, name: string): Augment {
  return {
    key,
    name,
    description: '描述',
    imageUrl: `https://img.test/${key}.png`,
    rarity: 'gold',
    opTier: 'A',
  };
}

const AUG_A = makeAugment('aug-a', '符文甲');

function Harness({ augment }: { augment: Augment | null }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        无关更新 {tick}
      </button>
      <AugmentCard augment={augment} />
    </div>
  );
}

describe('AugmentCard memo', () => {
  beforeEach(() => {
    probe.renders = 0;
  });

  it('父级无关状态更新时不重渲染，augment 变化时正常重渲染', () => {
    const { rerender } = render(<Harness augment={AUG_A} />);
    expect(probe.renders).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /无关更新/ }));
    expect(probe.renders).toBe(1);

    rerender(<Harness augment={makeAugment('aug-b', '符文乙')} />);
    expect(probe.renders).toBe(2);

    rerender(<Harness augment={null} />);
    expect(probe.renders).toBe(3);
  });
});
