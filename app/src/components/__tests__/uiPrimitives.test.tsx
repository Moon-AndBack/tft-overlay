import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Toggle } from '../ui/Toggle';
import { Chip } from '../ui/Chip';
import { Tag } from '../ui/Tag';
import { Card } from '../ui/Card';
import { SectionTitle } from '../ui/SectionTitle';
import {
  AugmentsIcon,
  BrandMarkIcon,
  ChampionsIcon,
  CloseIcon,
  CollapseIcon,
  CompsIcon,
  FavoritesIcon,
  ItemsIcon,
  MinimizeIcon,
  PinIcon,
  RecommendIcon,
  RefreshIcon,
  SearchIcon,
} from '../ui/icons';

describe('Button', () => {
  it('默认 .btn + type=button，并响应点击', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>确定</Button>);
    const btn = screen.getByRole('button', { name: '确定' });
    expect(btn).toHaveClass('btn');
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).not.toHaveAttribute('aria-pressed');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('映射 variant / size / active 到旧类名', () => {
    render(
      <>
        <Button variant="primary" size="sm" active>
          主按钮
        </Button>
        <Button variant="ghost" size="xs">
          幽灵
        </Button>
        <Button variant="danger-ghost">危险</Button>
      </>,
    );
    const primary = screen.getByRole('button', { name: '主按钮' });
    expect(primary).toHaveClass('btn', 'btn-primary', 'btn-sm', 'is-active');
    expect(primary).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '幽灵' })).toHaveClass('btn', 'btn-ghost', 'btn-xs');
    expect(screen.getByRole('button', { name: '危险' })).toHaveClass('btn', 'btn-danger-ghost');
  });
});

describe('IconButton', () => {
  it('label 生成 aria-label / title，active/busy 映射类与 aria', () => {
    const onClick = vi.fn();
    render(
      <IconButton label="收藏阵容" active busy onClick={onClick}>
        ★
      </IconButton>,
    );
    const btn = screen.getByRole('button', { name: '收藏阵容' });
    expect(btn).toHaveAttribute('title', '收藏阵容');
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveClass('icon-btn', 'is-active', 'is-busy');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('非激活态不输出 aria-pressed，可覆盖 title', () => {
    render(
      <IconButton label="收藏" title="收藏阵容" size="sm">
        ☆
      </IconButton>,
    );
    const btn = screen.getByRole('button', { name: '收藏' });
    expect(btn).toHaveAttribute('title', '收藏阵容');
    expect(btn).not.toHaveAttribute('aria-pressed');
    expect(btn).toHaveClass('icon-btn', 'icon-btn-sm');
  });
});

describe('Toggle', () => {
  it('aria-pressed 同步并由点击取反回调', () => {
    const onPressedChange = vi.fn();
    const { rerender } = render(
      <Toggle pressed label="置顶" className="btn btn-sm pin-btn" onPressedChange={onPressedChange}>
        已置顶
      </Toggle>,
    );
    const btn = screen.getByRole('button', { name: '置顶' });
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveClass('is-active');
    fireEvent.click(btn);
    expect(onPressedChange).toHaveBeenCalledWith(false);

    rerender(
      <Toggle pressed={false} label="置顶" className="btn btn-sm pin-btn" onPressedChange={onPressedChange}>
        未置顶
      </Toggle>,
    );
    const next = screen.getByRole('button', { name: '置顶' });
    expect(next).toHaveAttribute('aria-pressed', 'false');
    expect(next).not.toHaveClass('is-active');
    fireEvent.click(next);
    expect(onPressedChange).toHaveBeenLastCalledWith(true);
  });
});

describe('Chip / Tag / Card / SectionTitle', () => {
  it('Chip 无 onClick 渲染 span，有 onClick 渲染按钮', () => {
    const onClick = vi.fn();
    const { container } = render(
      <>
        <Chip tone="accent" active title="静态">
          静态
        </Chip>
        <Chip pressed={false} onClick={onClick}>
          可点
        </Chip>
      </>,
    );
    const span = screen.getByText('静态');
    expect(span.tagName).toBe('SPAN');
    expect(span).toHaveClass('chip', 'chip-accent', 'is-active');
    const btn = screen.getByRole('button', { name: '可点' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('.chip')).toHaveLength(2);
  });

  it('Tag 映射 tag-{variant}，缺省仅 .tag', () => {
    const { container } = render(
      <>
        <Tag variant="cost" title="费用">
          费用 24
        </Tag>
        <Tag variant="unlock">解锁</Tag>
        <Tag>段位 大师</Tag>
      </>,
    );
    expect(screen.getByText('费用 24')).toHaveClass('tag', 'tag-cost');
    expect(screen.getByText('解锁')).toHaveClass('tag', 'tag-unlock');
    const plain = screen.getByText('段位 大师');
    expect(plain).toHaveClass('tag');
    expect(plain.className).toBe('tag');
    expect(container.querySelectorAll('.tag')).toHaveLength(3);
  });

  it('Card 支持 card / soft 与 as 语义标签', () => {
    const { container } = render(
      <>
        <Card className="extra" id="c1">
          默认
        </Card>
        <Card variant="soft" as="section" aria-label="软卡">
          柔和
        </Card>
      </>,
    );
    const first = container.querySelector('#c1');
    expect(first?.tagName).toBe('DIV');
    expect(first).toHaveClass('card', 'extra');
    const second = screen.getByLabelText('软卡');
    expect(second.tagName).toBe('SECTION');
    expect(second).toHaveClass('card-soft');
  });

  it('SectionTitle 渲染 section-head / title / 可选 meta', () => {
    const { container } = render(
      <>
        <SectionTitle title="站位参考" meta="7 列 × 4 行" />
        <SectionTitle title="无 meta" />
      </>,
    );
    const heads = container.querySelectorAll('.section-head');
    expect(heads).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 3, name: '站位参考' })).toHaveClass('section-title');
    expect(heads[0].querySelector('.section-meta.muted')?.textContent).toBe('7 列 × 4 行');
    expect(heads[1].querySelector('.section-meta')).toBeNull();
  });
});

describe('icons', () => {
  it('全部图标导出为内联 SVG（currentColor + aria-hidden）', () => {
    const icons = [
      BrandMarkIcon,
      CompsIcon,
      ChampionsIcon,
      AugmentsIcon,
      ItemsIcon,
      RecommendIcon,
      FavoritesIcon,
      PinIcon,
      CollapseIcon,
      MinimizeIcon,
      CloseIcon,
      RefreshIcon,
      SearchIcon,
    ];
    const { container } = render(
      <div>
        {icons.map((Icon, index) => (
          <Icon key={index} />
        ))}
      </div>,
    );
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(13);
    svgs.forEach((svg) => {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveAttribute('viewBox');
    });
    expect(container.querySelectorAll('svg[stroke="currentColor"]').length).toBe(12);
  });
});
