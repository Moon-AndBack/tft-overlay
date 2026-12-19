import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SafeImg } from '../ui/SafeImg';

describe('SafeImg', () => {
  it('合法 http/https 渲染懒加载 img', () => {
    const { container } = render(<SafeImg src=" https://img.test/a.png " alt="头像" className="item-icon" title="提示" />);
    const img = screen.getByRole('img', { name: '头像' });
    expect(img.tagName).toBe('IMG');
    expect(img).toHaveAttribute('src', 'https://img.test/a.png');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');
    expect(img).toHaveAttribute('title', '提示');
    expect(img).toHaveClass('img', 'item-icon');
    expect(container.querySelector('.img-fallback')).toBeNull();
  });

  it.each(['', '   ', 'javascript:alert(1)', 'data:image/png;base64,xx', 'ftp://x/a.png', 'not-a-url', null, undefined])(
    '非法 URL（%s）直接渲染 .img-fallback 占位',
    (src) => {
      const { container } = render(<SafeImg src={src} alt="劫" className="item-icon" />);
      const fallback = screen.getByRole('img', { name: '劫' });
      expect(fallback.tagName).toBe('SPAN');
      expect(fallback).toHaveClass('img-fallback', 'img', 'item-icon');
      expect(fallback).toHaveAttribute('title', '劫');
      expect(fallback).toHaveTextContent('劫');
      expect(container.querySelector('img')).toBeNull();
    },
  );

  it('显式 glyph / 空 alt 回退到 ?', () => {
    render(
      <>
        <SafeImg src="" alt="劫" glyph="解" />
        <SafeImg src={null} alt="" />
      </>,
    );
    const glyph = screen.getByRole('img', { name: '劫' });
    expect(glyph.textContent).toBe('解');
    const unknown = screen.getByRole('img', { name: '' });
    expect(unknown.textContent).toBe('?');
  });

  it('图片 onError 后切换为占位且不抛错', () => {
    const { container } = render(<SafeImg src="https://img.test/broken.png" alt="阿狸" className="unit-avatar-img" />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(() => fireEvent.error(img as HTMLImageElement)).not.toThrow();
    expect(container.querySelector('img')).toBeNull();
    const fallback = container.querySelector('.img-fallback');
    expect(fallback).not.toBeNull();
    expect(fallback).toHaveClass('img-fallback', 'img', 'unit-avatar-img');
    expect(fallback).toHaveAttribute('role', 'img');
    expect(fallback).toHaveAttribute('aria-label', '阿狸');
    expect(fallback).toHaveTextContent('阿');
  });

  it('失败后 src 变化可恢复为 img', () => {
    const { container, rerender } = render(<SafeImg src="https://img.test/a.png" alt="A" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('.img-fallback')).not.toBeNull();
    rerender(<SafeImg src="https://img.test/b.png" alt="A" />);
    expect(container.querySelector('.img-fallback')).toBeNull();
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://img.test/b.png');
  });
});
