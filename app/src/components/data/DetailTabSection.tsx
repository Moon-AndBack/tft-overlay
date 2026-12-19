import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

export interface DetailTabItem {
  key: string;
  label: string;
  content: ReactNode;
}

export interface DetailTabSectionProps {
  items: readonly DetailTabItem[];
  /** 初始活动 tab；缺省/非法时回退首项 */
  defaultKey?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * 详情页顶级 tab 容器（出装排行 / 适配阵容，英雄详情与合成推荐共用）：
 * .segmented[role=tablist] + .segment[role=tab][aria-selected][aria-controls] + [role=tabpanel]。
 * 所有面板保持挂载，非活动面板用 hidden 隐藏（.detail-tab-panel[hidden] 不占位），
 * 切回时保留面板内部状态（子 tab / 搜索 / 排序 / 页码等）。
 */
export function DetailTabSection({
  items,
  defaultKey,
  ariaLabel = '详情内容',
  className,
}: DetailTabSectionProps) {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeKey, setActiveKey] = useState<string>(() => {
    if (defaultKey && items.some((item) => item.key === defaultKey)) return defaultKey;
    return items[0]?.key ?? '';
  });

  const tabId = (key: string) => `${baseId}-tab-${key}`;
  const panelId = (key: string) => `${baseId}-panel-${key}`;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (items.length === 0) return;
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % items.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    if (next < 0) return;
    event.preventDefault();
    setActiveKey(items[next].key);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className={['detail-section', 'card-soft', 'detail-tab-section', className].filter(Boolean).join(' ')}>
      <div className="detail-tab-bar">
        <div className="segmented detail-tab-list" role="tablist" aria-label={ariaLabel}>
          {items.map((item, index) => {
            const active = item.key === activeKey;
            return (
              <button
                key={item.key}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                id={tabId(item.key)}
                type="button"
                role="tab"
                className={`segment detail-tab-btn${active ? ' is-active' : ''}`}
                aria-selected={active}
                aria-controls={panelId(item.key)}
                data-detail-tab={item.key}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveKey(item.key)}
                onKeyDown={(event) => handleKeyDown(event, index)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <div
            key={item.key}
            id={panelId(item.key)}
            role="tabpanel"
            aria-labelledby={tabId(item.key)}
            className="detail-tab-panel"
            data-detail-panel={item.key}
            hidden={!active}
          >
            {item.content}
          </div>
        );
      })}
    </div>
  );
}
