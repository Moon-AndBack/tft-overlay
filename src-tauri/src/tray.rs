//! 系统托盘图标与自绘右键菜单（`tray-menu` 小窗口）。
//!
//! - 托盘左键（Up）→ 显示/聚焦主窗口（若处于贴顶收起则先隐藏 peek 并复位 PeekState）；
//!   不绑定系统原生菜单，也不补任务栏按钮（保持 Alt+Tab 隐藏 / 任务栏无图标）。
//! - 托盘右键（Up）→ 在光标附近打开自绘菜单窗口 `tray-menu`（`index.html?tray-menu=1`），
//!   菜单样式/交互由前端 `TrayMenu` 组件实现；Rust 只负责窗口创建/定位/显示/隐藏与命令。
//! - 主窗口关闭按钮默认隐藏到托盘（见 lib.rs `on_window_event`）；托盘菜单「退出」或设置中
//!   禁用托盘图标后关闭主窗口才真正退出。退出流程用 `EXITING` 标志绕过「关闭隐藏到托盘」，
//!   先隐藏窗口再 `app.exit(0)` 防闪。
//! - 设置里可启用/禁用托盘图标（`tray_set_enabled`）：状态存 `TRAY_ENABLED`（默认启用），
//!   禁用时隐藏 `tray-menu` 并调用 `TrayIcon::set_visible(false)`。

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

use crate::{diag, peek_window, popup_surface};

pub const TRAY_ID: &str = "main-tray";
pub const TRAY_MENU_LABEL: &str = "tray-menu";
const TRAY_MENU_QUERY: &str = "index.html?tray-menu=1";
/// 自绘托盘菜单逻辑尺寸（与前端 `.tray-menu` 两行菜单 + 4px 内边距一致）。
const TRAY_MENU_WIDTH: f64 = 140.0;
const TRAY_MENU_HEIGHT: f64 = 88.0;
const TRAY_TOOLTIP: &str = "TFT 助手";
const MAIN_WINDOW_LABEL: &str = "main";
const PEEK_WINDOW_LABEL: &str = "peek";

/// 真正退出流程已开始：用于绕过主窗口「关闭隐藏到托盘」的拦截并避免重复退出。
static EXITING: AtomicBool = AtomicBool::new(false);

/// 是否启用系统托盘图标（默认启用；由设置项 `trayEnabled` 经 `tray_set_enabled` 同步）。
static TRAY_ENABLED: AtomicBool = AtomicBool::new(true);

/// 是否已进入真正退出流程。
pub fn is_exiting() -> bool {
    EXITING.load(Ordering::SeqCst)
}

/// 当前是否启用系统托盘图标。
pub(crate) fn is_tray_enabled() -> bool {
    TRAY_ENABLED.load(Ordering::SeqCst)
}

/// 主窗口收到关闭请求时的处理方式。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CloseAction {
    /// 真正退出流程已接管：不拦截关闭，交给退出/销毁。
    AllowClose,
    /// 隐藏主窗口到托盘（托盘启用）。
    HideToTray,
    /// 托盘已禁用：走真正退出路径（清理 peek → 隐藏主窗口 → 退出进程）。
    ExitApp,
}

/// 关闭主窗口的处理决策（纯函数，便于单测）：
/// 退出流程中放行；托盘启用时隐藏到托盘；托盘禁用时直接退出。
pub(crate) fn close_action(exiting: bool, tray_enabled: bool) -> CloseAction {
    if exiting {
        CloseAction::AllowClose
    } else if tray_enabled {
        CloseAction::HideToTray
    } else {
        CloseAction::ExitApp
    }
}

/// 创建隐藏的自绘托盘菜单窗口 `tray-menu`：无边框/透明/置顶/不占任务栏/创建参数聚焦
/// （点击菜单外部失焦后由前端自动隐藏）。
pub fn create_tray_menu_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    let menu = WebviewWindowBuilder::new(
        app,
        TRAY_MENU_LABEL,
        WebviewUrl::App(TRAY_MENU_QUERY.into()),
    )
    .title("")
    .inner_size(TRAY_MENU_WIDTH, TRAY_MENU_HEIGHT)
    .decorations(false)
    .transparent(true)
    .no_redirection_bitmap(true)
    .shadow(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .resizable(false)
    .visible(false)
    .focused(true)
    .build()
    .map_err(|err| format!("创建托盘菜单窗口失败: {err}"))?;
    // 走通用弹出层表面规范化：强制 WS_POPUP/WS_EX_TOOLWINDOW、无边框/暗色/DWM 圆角偏好，
    // 不做区域裁剪；WebView2 per-pixel 透明 + 前端 CSS 四角 8px 圆角直接合成抗锯齿。
    if let Ok(hwnd) = menu.hwnd() {
        popup_surface::install_popup_subclass(hwnd);
    }
    popup_surface::reapply_popup_native_style(&menu);
    diag::log("tray_menu_create", "ok");
    Ok(menu)
}

/// 创建常驻系统托盘图标（应用默认图标；左键显示主窗口，右键打开自绘菜单）。
pub fn create_tray(app: &AppHandle) -> Result<(), String> {
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(TRAY_TOOLTIP)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } => {
                if let Err(err) = show_main_window(tray.app_handle(), "tray_left_click") {
                    diag::log("tray_show_fail", &err);
                }
            }
            TrayIconEvent::Click {
                button: MouseButton::Right,
                button_state: MouseButtonState::Up,
                position,
                ..
            } => {
                diag::log(
                    "tray_menu_open",
                    &format!("x={:.0} y={:.0}", position.x, position.y),
                );
                if let Err(err) = open_tray_menu(tray.app_handle(), position) {
                    diag::log("tray_menu_open_fail", &err);
                    eprintln!("[tray] {err}");
                }
            }
            _ => {}
        });
    match app.default_window_icon().cloned() {
        Some(icon) => builder = builder.icon(icon),
        None => diag::log("tray_icon_missing", "default_window_icon=none"),
    }
    builder
        .build(app)
        .map_err(|err| format!("创建系统托盘图标失败: {err}"))?;
    diag::log("tray_create", &format!("id={TRAY_ID}"));
    Ok(())
}

/// 计算自绘菜单左上角的物理坐标：默认贴光标右下方，超出工作区右/下边时翻到左/上方，
/// 最后 clamp 到工作区内，避免菜单落到屏幕外或任务栏后面。
fn tray_menu_position(
    cursor_x: f64,
    cursor_y: f64,
    menu_width: u32,
    menu_height: u32,
    work_x: i32,
    work_y: i32,
    work_width: u32,
    work_height: u32,
) -> (i32, i32) {
    let mw = menu_width as i64;
    let mh = menu_height as i64;
    let wx = work_x as i64;
    let wy = work_y as i64;
    let right = wx + work_width as i64;
    let bottom = wy + work_height as i64;
    let mut x = cursor_x.round() as i64;
    let mut y = cursor_y.round() as i64;
    if x + mw > right {
        x -= mw;
    }
    if y + mh > bottom {
        y -= mh;
    }
    let max_x = (right - mw).max(wx);
    let max_y = (bottom - mh).max(wy);
    (x.clamp(wx, max_x) as i32, y.clamp(wy, max_y) as i32)
}

/// 右键事件：定位并显示自绘托盘菜单窗口（靠近光标/托盘图标，并 clamp 到当前显示器工作区）。
fn open_tray_menu(app: &AppHandle, cursor: PhysicalPosition<f64>) -> Result<(), String> {
    let menu = app
        .get_webview_window(TRAY_MENU_LABEL)
        .ok_or_else(|| "托盘菜单窗口不存在，请重启应用".to_string())?;
    let monitor = app
        .monitor_from_point(cursor.x, cursor.y)
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten());
    let scale = monitor
        .as_ref()
        .map(|m| m.scale_factor())
        .filter(|s| s.is_finite() && *s > 0.0)
        .unwrap_or(1.0);
    let menu_width = (TRAY_MENU_WIDTH * scale).round().max(1.0) as u32;
    let menu_height = (TRAY_MENU_HEIGHT * scale).round().max(1.0) as u32;
    let (x, y) = match monitor.as_ref() {
        Some(m) => {
            let area = m.work_area();
            tray_menu_position(
                cursor.x,
                cursor.y,
                menu_width,
                menu_height,
                area.position.x,
                area.position.y,
                area.size.width,
                area.size.height,
            )
        }
        None => (cursor.x.round() as i32, cursor.y.round() as i32),
    };
    menu.set_position(PhysicalPosition::new(x, y))
        .map_err(|err| format!("定位托盘菜单失败: {err}"))?;
    menu.show()
        .map_err(|err| format!("显示托盘菜单失败: {err}"))?;
    // show() 经 tao 重写完整样式并 SWP_FRAMECHANGED，重新规范化确保无边框与透明。
    popup_surface::reapply_popup_native_style(&menu);
    if let Err(err) = menu.set_focus() {
        diag::log("tray_menu_focus_fail", &err.to_string());
    }
    diag::log(
        "tray_menu_show",
        &format!("pos=({x},{y}) size={menu_width}x{menu_height} scale={scale}"),
    );
    Ok(())
}

/// 隐藏自绘托盘菜单窗口（未显示或不存在时静默忽略），并重新规范化其弹出层样式。
pub fn hide_tray_menu(app: &AppHandle) {
    if let Some(menu) = app.get_webview_window(TRAY_MENU_LABEL) {
        if menu.is_visible().unwrap_or(false) {
            if let Err(err) = menu.hide() {
                diag::log("tray_menu_hide_fail", &err.to_string());
            }
            popup_surface::reapply_popup_native_style(&menu);
        }
    }
}

/// 复位主窗口位置与 PeekState：若主窗口仍处于展开/收起滑动带 [top−H, top]（动画未完成或异常），
/// 恢复到 enter_peek 保存的顶部位置；用户已移走窗口或已在顶部时不强拉，仅清理保存值。
pub fn restore_main_position_if_needed(app: &AppHandle) {
    let saved = app
        .try_state::<peek_window::PeekState>()
        .and_then(|state| state.take_saved_main_pos());
    if let Some(state) = app.try_state::<peek_window::PeekState>() {
        match state.phase.try_lock() {
            Ok(mut phase) => *phase = peek_window::PeekPhase::Normal,
            Err(_) => diag::log("restore_peek_busy", "phase=locked"),
        }
    }
    let (Some((sx, sy)), Some(main)) = (saved, app.get_webview_window(MAIN_WINDOW_LABEL)) else {
        return;
    };
    let current = main.outer_position().ok().map(|pos| (pos.x, pos.y));
    let height = main.outer_size().map(|size| size.height).unwrap_or(0);
    if let Some(cur) = current {
        if !peek_window::main_position_needs_restore(cur, (sx, sy), height) {
            if cur != (sx, sy) {
                diag::log(
                    "restore_main_pos_skip",
                    &format!("cur=({},{}) saved=({sx},{sy})", cur.0, cur.1),
                );
            }
            return;
        }
    }
    match main.set_position(PhysicalPosition::new(sx, sy)) {
        Ok(()) => diag::log("restore_main_pos", &format!("from={current:?} to=({sx},{sy})")),
        Err(err) => diag::log("restore_main_pos_fail", &err.to_string()),
    }
}

/// 主窗口关闭到托盘时：收起正在显示的 peek 指示条并复位主窗口位置/PeekState，
/// 避免主窗口隐藏后小条仍挂着或停在 top−H。
pub fn hide_peek_for_close(app: &AppHandle) {
    if let Some(peek) = app.get_webview_window(PEEK_WINDOW_LABEL) {
        let _ = peek.hide();
        popup_surface::reapply_popup_native_style(&peek);
    }
    restore_main_position_if_needed(app);
}

/// 显示/聚焦主窗口（托盘左键或托盘菜单「显示窗口」）：先收起自绘菜单，若处于贴顶收起则
/// 隐藏 peek 并复位 PeekState，再取消最小化、显示并聚焦主窗口。不补任务栏按钮。
pub fn show_main_window(app: &AppHandle, source: &str) -> Result<(), String> {
    hide_tray_menu(app);
    diag::log(source, "show_main");
    let main = app
        .get_webview_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| "主窗口不存在，无法显示".to_string())?;
    if let Some(peek) = app.get_webview_window(PEEK_WINDOW_LABEL) {
        if peek.is_visible().unwrap_or(false) {
            if let Err(err) = peek.hide() {
                diag::log("tray_show_hide_peek_fail", &err.to_string());
            }
        }
        popup_surface::reapply_popup_native_style(&peek);
    }
    if main.is_minimized().unwrap_or(false) {
        if let Err(err) = main.unminimize() {
            diag::log("tray_show_unminimize_fail", &err.to_string());
        }
    }
    restore_main_position_if_needed(app);
    if let Err(err) = main.show() {
        diag::log("tray_show_main_fail", &err.to_string());
        return Err(format!("显示主窗口失败: {err}"));
    }
    if let Err(err) = main.set_focus() {
        diag::log("tray_show_focus_fail", &err.to_string());
        return Err(format!("聚焦主窗口失败: {err}"));
    }
    diag::log(
        "tray_show_done",
        &format!(
            "main_visible={} main_minimized={}",
            main.is_visible().unwrap_or(false),
            main.is_minimized().unwrap_or(false)
        ),
    );
    Ok(())
}

/// 真正退出应用（托盘菜单「退出」，或托盘禁用后关闭主窗口触发）：置 `EXITING` 绕过
/// 「关闭隐藏到托盘」，先隐藏菜单/peek/主窗口并销毁 peek，最后 `app.exit(0)`，
/// 避免可见状态销毁露出原生标题栏或残留。
pub fn quit_app(app: &AppHandle, source: &str) {
    if EXITING.swap(true, Ordering::SeqCst) {
        diag::log(source, "quit_ignored");
        return;
    }
    diag::log(source, "quit_begin");
    hide_tray_menu(app);
    restore_main_position_if_needed(app);
    if let Some(peek) = app.get_webview_window(PEEK_WINDOW_LABEL) {
        let _ = peek.hide();
        let _ = peek.destroy();
    }
    if let Some(main) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = main.hide();
    }
    diag::log(source, "quit_exit");
    app.exit(0);
}

/// 托盘菜单「显示窗口」：隐藏菜单并显示/聚焦主窗口。
#[tauri::command]
pub fn tray_show_main(app: AppHandle) -> Result<(), String> {
    show_main_window(&app, "tray_show")
}

/// 托盘菜单「退出」：真正退出应用（隐藏到托盘状态下的唯一退出入口）。
#[tauri::command]
pub fn tray_quit(app: AppHandle) {
    quit_app(&app, "tray_quit");
}

/// Esc / 失焦时由前端调用：隐藏自绘托盘菜单窗口。
#[tauri::command]
pub fn tray_menu_hide(app: AppHandle) {
    hide_tray_menu(&app);
}

/// 启用/禁用系统托盘图标（设置项 `trayEnabled`）：
/// 更新 `TRAY_ENABLED`、记录 diag、按需隐藏 `tray-menu`，并调用 `TrayIcon::set_visible`。
/// 禁用后主窗口关闭按钮直接退出应用（见 lib.rs `on_window_event`）。
#[tauri::command]
pub fn tray_set_enabled(app: AppHandle, enabled: bool) -> Result<(), String> {
    TRAY_ENABLED.store(enabled, Ordering::SeqCst);
    diag::log("tray_enabled", if enabled { "true" } else { "false" });
    if !enabled {
        hide_tray_menu(&app);
    }
    let tray = app
        .tray_by_id(TRAY_ID)
        .ok_or_else(|| "系统托盘图标不存在".to_string())?;
    tray.set_visible(enabled)
        .map_err(|err| format!("切换系统托盘图标可见性失败: {err}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tray_menu_window_uses_popup_surface_without_peek_region() {
        // 回归防护（T33）：tray-menu 与 peek 共用通用弹出层表面规范化（无 peek region 裁剪），
        // 启用 no_redirection_bitmap 由 WebView2 合成四角 CSS 圆角，不再被裁成上直底圆。
        const SOURCE: &str = include_str!("tray.rs");
        let production = SOURCE.split("#[cfg(test)]").next().unwrap_or(SOURCE);
        let start = production.find("pub fn create_tray_menu_window").unwrap();
        let end = production[start..]
            .find("\n}\n")
            .map(|offset| start + offset)
            .unwrap();
        let body = &production[start..end];
        for needle in [
            ".no_redirection_bitmap(true)",
            ".transparent(true)",
            "popup_surface::install_popup_subclass",
            "popup_surface::reapply_popup_native_style",
        ] {
            assert!(body.contains(needle), "tray-menu 创建应包含 {needle}");
        }
        for forbidden in [
            "SetWindowRgn",
            "DwmEnableBlurBehindWindow",
            "apply_peek_region",
            "install_peek_subclass",
            "reapply_peek_native_style",
        ] {
            assert!(
                !production.contains(forbidden),
                "tray.rs 不应再包含 {forbidden}"
            );
        }
    }

    #[test]
    fn tray_menu_position_prefers_right_below_cursor() {
        let pos = tray_menu_position(100.0, 120.0, 140, 88, 0, 0, 1920, 1040);
        assert_eq!(pos, (100, 120));
    }

    #[test]
    fn tray_menu_position_flips_left_and_up_when_overflowing_work_area() {
        // 托盘在右下角：光标 (1900, 1030) + 菜单 140×88 超出右/下边界 → 翻到光标左/上方。
        let pos = tray_menu_position(1900.0, 1030.0, 140, 88, 0, 0, 1920, 1040);
        assert_eq!(pos, (1760, 942));
    }

    #[test]
    fn tray_menu_position_clamps_into_work_area_on_offsets_and_negative_coords() {
        // 副屏工作区起点偏移 (1920, 40)。
        assert_eq!(
            tray_menu_position(1930.0, 80.0, 140, 88, 1920, 40, 1920, 1040),
            (1930, 80)
        );
        // 光标在工作区左侧之外：clamp 到工作区左缘。
        assert_eq!(
            tray_menu_position(1900.0, 100.0, 140, 88, 1920, 40, 1920, 1040),
            (1920, 100)
        );
        // 负坐标主屏工作区 (-1920, 0, 1920×1040)：右边界为 0，菜单翻到光标左侧并 clamp。
        assert_eq!(
            tray_menu_position(-10.0, 500.0, 140, 88, -1920, 0, 1920, 1040),
            (-150, 500)
        );
    }

    #[test]
    fn tray_menu_position_handles_work_area_smaller_than_menu() {
        // 极小工作区：clamp 后贴工作区左上角，不 panic、不越出工作区。
        let pos = tray_menu_position(500.0, 500.0, 140, 88, 10, 20, 100, 60);
        assert_eq!(pos, (10, 20));
    }

    #[test]
    fn initial_state_is_not_exiting() {
        assert!(!is_exiting());
    }

    #[test]
    fn initial_state_tray_is_enabled() {
        assert!(is_tray_enabled());
    }

    #[test]
    fn close_action_exits_when_exiting() {
        assert_eq!(close_action(true, true), CloseAction::AllowClose);
        assert_eq!(close_action(true, false), CloseAction::AllowClose);
    }

    #[test]
    fn close_action_hides_to_tray_when_tray_enabled() {
        assert_eq!(close_action(false, true), CloseAction::HideToTray);
    }

    #[test]
    fn close_action_exits_app_when_tray_disabled() {
        assert_eq!(close_action(false, false), CloseAction::ExitApp);
    }
}
