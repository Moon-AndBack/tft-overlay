export interface TauriBannerProps {
  /** 非 Tauri 环境（is-browser）时为 true，显示降级提示。 */
  visible: boolean;
}

/** 浏览器环境降级提示（对齐旧 index.html 的 #tauri-banner，文案逐字一致）。 */
export function TauriBanner({ visible }: TauriBannerProps) {
  if (!visible) return null;
  return (
    <div id="tauri-banner" className="tauri-banner" role="alert">
      需在 Tauri 应用中运行：请通过 TFT 助手桌面端打开本界面。
    </div>
  );
}
