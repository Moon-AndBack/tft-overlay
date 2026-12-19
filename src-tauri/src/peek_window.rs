//! 贴顶自动收起指示条独立小窗口（方案 3）：隐藏主窗口，显示 15px 高无 caption 的 `peek`。
//! 窗口以 `transparent(true)` + `no_redirection_bitmap(true)` 创建：WebView2 per-pixel 透明，
//! CSS 圆角（「上直底圆」由前端 CSS 决定）直接合成抗锯齿，不再使用 GDI 区域裁剪或空区域
//! blur-behind 重放。
//! tao 每次 `show`/`hide`/`set_always_on_top` 都会重写 `GWL_STYLE`/`GWL_EXSTYLE` 并
//! `SWP_FRAMECHANGED`（重置 DWM 属性），故创建后与每次状态变化后都必须经 `popup_surface`
//! 重新规范化：强制 `WS_POPUP`/`WS_EX_TOOLWINDOW`、边框色 NONE / 厚度 0、暗色模式、DWM 圆角
//! 偏好 `DWMWCP_DONOTROUND`（`ROUND` 会画无法清除的 1px 圆角亮线）。不设 NC 策略。

use std::sync::{Mutex, MutexGuard, TryLockError};
use std::time::Duration;

use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::IsWindow;

use crate::popup_surface;
const MAIN_WINDOW_LABEL: &str = "main";
const PEEK_WINDOW_LABEL: &str = "peek";
const PEEK_LOGICAL_HEIGHT: f64 = 15.0; // 与前端 PeekWindow CSS 高度（--peek-h: 15px）一致
const PEEK_INITIAL_WIDTH: f64 = 490.0; // 创建时宽度；enter_peek 按主窗口物理宽度覆盖
const TASKBAR_RETRY_DELAY_MS: u64 = 100; // 任务栏按钮补加重试延迟
/// 展开时发给主窗口前端的事件：主窗口从 top−H 用 rAF 滑回 top。
const PEEK_EXPANDED_EVENT: &str = "peek-expanded";

fn peek_height_pixels(scale_factor: f64) -> u32 {
    let valid = scale_factor.is_finite() && scale_factor > 0.0;
    let scale = if valid { scale_factor } else { 1.0 };
    ((PEEK_LOGICAL_HEIGHT * scale).round() as u32).max(1)
}
/// 指示条几何：左缘对齐主窗口，顶边贴工作区顶边，宽随主窗口，高 = round(15 × scale)。
fn peek_window_geometry(
    main_x: i32,
    main_width: u32,
    work_area_top: i32,
    scale_factor: f64,
) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let height = peek_height_pixels(scale_factor);
    (
        PhysicalPosition::new(main_x, work_area_top),
        PhysicalSize::new(main_width, height),
    )
}
fn read_opt<T>(result: tauri::Result<T>, what: &str) -> Result<T, String> {
    result.map_err(|err| format!("{what}失败: {err}"))
}

/// 进入收起时保存主窗口展开后的顶部位置：前端收起动画会把主窗口上移一个窗口高度 H，
/// 若 outer_position 正处于 workArea.y − H（收起动画终点）则还原为 workArea.y；
/// 否则保留当前位置（例如主窗口被移动后不在顶部）。
fn saved_main_top_position(
    main_x: i32,
    main_y: i32,
    main_height: u32,
    work_area_top: i32,
) -> (i32, i32) {
    let collapsed_y = i64::from(work_area_top) - i64::from(main_height);
    if i64::from(main_y) == collapsed_y {
        (main_x, work_area_top)
    } else {
        (main_x, main_y)
    }
}

/// 展开动画起始位置：保存的顶部位置向上偏移主窗口物理高度 H（top − H）。
fn expanded_start_position(saved_x: i32, saved_y: i32, main_height: u32) -> (i32, i32) {
    let offset_y = i64::from(saved_y) - i64::from(main_height);
    let y = offset_y.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32;
    (saved_x, y)
}

/// 主窗口当前位置是否仍在竖直滑动带 [saved_y − H, saved_y] 内（x 与保存值一致）且尚未回到顶部：
/// 仅在展开/收起动画未完成或异常时返回 true，用于托盘等路径复位；用户已移走窗口时不强拉。
pub(crate) fn main_position_needs_restore(
    current: (i32, i32),
    saved: (i32, i32),
    main_height: u32,
) -> bool {
    if current == saved || current.0 != saved.0 {
        return false;
    }
    let delta = i64::from(saved.1) - i64::from(current.1);
    (0..=i64::from(main_height)).contains(&delta)
}
/// 串行化 `enter_peek` / `expand_from_peek`（`try_lock` 失败视为重入）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub(crate) enum PeekPhase {
    #[default]
    Normal,
    Peeking,
}
#[derive(Default)]
pub struct PeekState {
    pub(crate) phase: Mutex<PeekPhase>,
    /// 保存主窗口展开后的顶部物理坐标（x, y），供 expand 起始偏移与托盘/关闭路径复位。
    saved_main_pos: Mutex<Option<(i32, i32)>>,
}

impl PeekState {
    fn try_begin(&self) -> Result<MutexGuard<'_, PeekPhase>, String> {
        match self.phase.try_lock() {
            Ok(guard) => Ok(guard),
            Err(TryLockError::WouldBlock) => {
                Err("贴顶收起状态切换正在进行中，请稍后重试".to_string())
            }
            Err(TryLockError::Poisoned(_)) => Err("贴顶收起状态异常，请重启应用".to_string()),
        }
    }
    pub(crate) fn save_main_pos(&self, pos: (i32, i32)) {
        *self
            .saved_main_pos
            .lock()
            .unwrap_or_else(|err| err.into_inner()) = Some(pos);
    }
    pub(crate) fn saved_main_pos(&self) -> Option<(i32, i32)> {
        *self
            .saved_main_pos
            .lock()
            .unwrap_or_else(|err| err.into_inner())
    }
    pub(crate) fn take_saved_main_pos(&self) -> Option<(i32, i32)> {
        self.saved_main_pos
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .take()
    }
}

/// 创建隐藏的 peek 窗口并做原生样式规范化（空格标题，避免原生标题「TFT 助手」重影）。
pub fn create_peek_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    let peek = WebviewWindowBuilder::new(
        app,
        PEEK_WINDOW_LABEL,
        WebviewUrl::App("index.html?peek=1".into()),
    )
    .title("")
    .inner_size(PEEK_INITIAL_WIDTH, PEEK_LOGICAL_HEIGHT)
    .decorations(false)
    .transparent(true)
    .no_redirection_bitmap(true)
    .shadow(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .resizable(false)
    .visible(false)
    .focused(false)
    .build()
    .map_err(|err| format!("创建 peek 窗口失败: {err}"))?;
    // 立即安装常驻子类并规范化（保留系统默认 NC 渲染策略）。
    match peek.hwnd() {
        Ok(hwnd) => popup_surface::install_popup_subclass(hwnd),
        Err(err) => eprintln!("[peek_window] 获取 peek 窗口 HWND 失败，跳过样式子类安装: {err}"),
    }
    popup_surface::reapply_popup_native_style(&peek);
    crate::diag::log("peek_create", "ok");
    Ok(peek)
}

fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| "主窗口不存在，无法切换贴顶收起状态".to_string())
}

fn peek_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(PEEK_WINDOW_LABEL)
        .ok_or_else(|| "贴顶指示条窗口不存在，请重启应用".to_string())
}

/// 立即补任务栏按钮并在 ~100ms 后于主线程再补一次（覆盖 shell 异步样式评估）。
fn restore_taskbar_tab(app: &AppHandle) {
    let Some(hwnd) = app
        .get_webview_window(MAIN_WINDOW_LABEL)
        .and_then(|window| window.hwnd().ok())
    else {
        return;
    };
    crate::window_chrome::ensure_taskbar_tab(hwnd);
    let app_handle = app.clone();
    let hwnd_addr = hwnd.0 as isize;
    let _ = std::thread::Builder::new()
        .name("peek-taskbar-retry".into())
        .spawn(move || {
            std::thread::sleep(Duration::from_millis(TASKBAR_RETRY_DELAY_MS));
            let _ = app_handle.run_on_main_thread(move || {
                let hwnd = HWND(hwnd_addr as *mut std::ffi::c_void);
                if unsafe { IsWindow(Some(hwnd)) }.as_bool() {
                    crate::window_chrome::ensure_taskbar_tab(hwnd);
                }
            });
        });
}

/// 进入贴顶收起：摆好 peek 后先隐藏主窗口再显示 peek（避免双显）；失败回滚并返回错误。
#[tauri::command]
pub fn enter_peek(app: AppHandle, state: State<'_, PeekState>) -> Result<(), String> {
    let mut phase = state.try_begin()?;
    let main = main_window(&app)?;
    // 最小化后 outerPosition 仍返回恢复位置（贴顶判定可能为真）：必须在进入 peek 前拒绝。
    if read_opt(main.is_minimized(), "读取主窗口最小化状态")? {
        crate::diag::log("peek_enter_rejected", "minimized=true");
        return Err("主窗口已最小化，不进入贴顶收起状态".to_string());
    }
    let main_visible = read_opt(main.is_visible(), "读取主窗口可见状态")?;
    if !main_visible {
        // 已在 peek 状态时重复调用视为幂等成功；其它情况拒绝进入。
        if *phase == PeekPhase::Peeking {
            return Ok(());
        }
        crate::diag::log("peek_enter_rejected", &format!("phase={phase:?}"));
        return Err("主窗口当前不可见，无法进入贴顶收起状态".to_string());
    }
    let peek = peek_window(&app)?;
    let main_position = read_opt(main.outer_position(), "读取主窗口位置")?;
    let main_size = read_opt(main.outer_size(), "读取主窗口尺寸")?;
    let monitor = read_opt(main.current_monitor(), "读取主窗口所在显示器")?
        .ok_or_else(|| "主窗口不在任何显示器上".to_string())?;
    let scale_factor = read_opt(main.scale_factor(), "读取主窗口缩放比例")?;
    let always_on_top = read_opt(main.is_always_on_top(), "读取主窗口置顶状态")?;
    let work_area = monitor.work_area();
    let saved_pos = saved_main_top_position(
        main_position.x,
        main_position.y,
        main_size.height,
        work_area.position.y,
    );
    state.save_main_pos(saved_pos);
    crate::diag::log(
        "peek_enter_saved_pos",
        &format!(
            "saved=({},{}) main_pos=({},{}) main_h={} work_top={}",
            saved_pos.0, saved_pos.1, main_position.x, main_position.y, main_size.height,
            work_area.position.y
        ),
    );
    let (position, size) = peek_window_geometry(
        main_position.x,
        main_size.width,
        work_area.position.y,
        scale_factor,
    );
    crate::diag::log(
        "peek_enter",
        &format!(
            "main_pos=({},{}) main_size={}x{} peek_pos=({},{}) peek_size={}x{} scale={scale_factor} work_top={} aot={always_on_top}",
            main_position.x, main_position.y, main_size.width, main_size.height,
            position.x, position.y, size.width, size.height, work_area.position.y
        ),
    );
    read_opt(peek.set_position(position), "设置贴顶指示条位置")?;
    read_opt(peek.set_size(size), "设置贴顶指示条尺寸")?;
    read_opt(
        peek.set_always_on_top(always_on_top),
        "同步贴顶指示条置顶状态",
    )?;
    // set_always_on_top 会经 tao 重写完整样式并 SWP_FRAMECHANGED（重置 DWM 属性），重新规范化。
    popup_surface::reapply_popup_native_style(&peek);
    // 先隐藏主窗口再显示 peek，避免短暂双显（主窗口标题栏「TFT 助手」露在条下方）。
    if let Err(err) = main.hide() {
        crate::diag::log("peek_enter_hide_main_fail", &err.to_string());
        return Err(format!("隐藏主窗口失败: {err}"));
    }
    if let Err(err) = peek.show() {
        crate::diag::log("peek_enter_show_peek_fail", &err.to_string());
        let _ = peek.hide();
        popup_surface::reapply_popup_native_style(&peek);
        let rollback = main.show();
        crate::diag::log("peek_enter_rollback", &format!("main_show={rollback:?}"));
        return Err(format!("显示贴顶指示条失败: {err}"));
    }
    // show() 改变 WS_VISIBLE，同样会经 tao 重写样式，再次规范化确保无 caption 与亮边。
    popup_surface::reapply_popup_native_style(&peek);
    crate::diag::log(
        "peek_enter_done",
        &format!(
            "main_visible={} peek_visible={}",
            main.is_visible().unwrap_or(false),
            peek.is_visible().unwrap_or(false)
        ),
    );

    *phase = PeekPhase::Peeking;
    Ok(())
}

/// 退出贴顶收起：隐藏 peek → 显示/聚焦主窗口 → 补回任务栏按钮；失败回滚并返回错误。
#[tauri::command]
pub fn expand_from_peek(app: AppHandle, state: State<'_, PeekState>) -> Result<(), String> {
    let mut phase = state.try_begin()?;
    let main = main_window(&app)?;
    let peek = app.get_webview_window(PEEK_WINDOW_LABEL);
    let saved_pos = state.saved_main_pos();
    let main_height = match saved_pos {
        Some(_) => match main.outer_size() {
            Ok(size) => size.height,
            Err(err) => {
                crate::diag::log("peek_expand_size_fail", &err.to_string());
                return Err(format!("读取主窗口尺寸失败: {err}"));
            }
        },
        None => 0,
    };
    let main_minimized = match main.is_minimized() {
        Ok(value) => value,
        Err(err) => {
            crate::diag::log("peek_expand_is_minimized_fail", &err.to_string());
            false
        }
    };
    let peek_visible = peek
        .as_ref()
        .and_then(|p| p.is_visible().ok())
        .unwrap_or(false);
    crate::diag::log(
        "peek_expand",
        &format!(
            "main_visible={} main_minimized={main_minimized} peek_present={} peek_visible={peek_visible}",
            main.is_visible().unwrap_or(false),
            peek.is_some(),
        ),
    );
    if let Some(peek) = &peek {
        if let Err(err) = peek.hide() {
            crate::diag::log("peek_expand_hide_peek_fail", &err.to_string());
            return Err(format!("隐藏贴顶指示条失败: {err}"));
        }
        popup_surface::reapply_popup_native_style(peek);
    }
    // 若主窗口已最小化：tao 的 set_focus 在 MINIMIZED 时会跳过聚焦，show 的 SW_SHOW 也不会恢复
    // 最小化窗口；因此先 unminimize（SW_RESTORE）再 show → set_focus（失败仅记录日志并继续）。
    if main_minimized {
        if let Err(err) = main.unminimize() {
            crate::diag::log("peek_expand_unminimize_fail", &err.to_string());
        }
    }
    // 展开起始位置：保存的顶部位置向上偏移主窗口物理高度 H（top − H），
    // show 后由前端 rAF 滑回顶部（复位由 tray/close/quit 路径兜底）。
    if let Some((saved_x, saved_y)) = saved_pos {
        let (start_x, start_y) = expanded_start_position(saved_x, saved_y, main_height);
        crate::diag::log(
            "peek_expand_offsets",
            &format!(
                "saved=({saved_x},{saved_y}) start=({start_x},{start_y}) main_h={main_height}"
            ),
        );
        if let Err(err) = main.set_position(PhysicalPosition::new(start_x, start_y)) {
            crate::diag::log("peek_expand_set_position_fail", &err.to_string());
            let _ = main.set_position(PhysicalPosition::new(saved_x, saved_y));
            if let Some(peek) = &peek {
                let _ = peek.show();
                popup_surface::reapply_popup_native_style(peek);
            }
            *phase = PeekPhase::Peeking;
            return Err(format!("设置主窗口展开起始位置失败: {err}"));
        }
    } else {
        crate::diag::log("peek_expand_offsets", "saved=none");
    }
    if let Err(err) = main.show() {
        crate::diag::log("peek_expand_show_main_fail", &err.to_string());
        if let Some((saved_x, saved_y)) = saved_pos {
            let _ = main.set_position(PhysicalPosition::new(saved_x, saved_y));
        }
        if let Some(peek) = &peek {
            let _ = peek.show();
            popup_surface::reapply_popup_native_style(peek);
        }
        return Err(format!("显示主窗口失败: {err}"));
    }
    if let Err(err) = main.set_focus() {
        crate::diag::log("peek_expand_focus_main_fail", &err.to_string());
        // 回滚：恢复主窗口到保存的顶部位置，重新隐藏主窗口并显示指示条。
        if let Some((saved_x, saved_y)) = saved_pos {
            let _ = main.set_position(PhysicalPosition::new(saved_x, saved_y));
        }
        let _ = main.hide();
        if let Some(peek) = &peek {
            let _ = peek.show();
            popup_surface::reapply_popup_native_style(peek);
        }
        *phase = PeekPhase::Peeking;
        return Err(format!("聚焦主窗口失败: {err}"));
    }
    // 通知主窗口前端从 top−H 用 rAF 滑回顶部；emit 失败时直接复位到保存的顶部位置。
    match main.emit(PEEK_EXPANDED_EVENT, ()) {
        Ok(()) => crate::diag::log("peek_expanded_emit", "ok"),
        Err(err) => {
            crate::diag::log("peek_expanded_emit_fail", &err.to_string());
            if let Some((saved_x, saved_y)) = saved_pos {
                let _ = main.set_position(PhysicalPosition::new(saved_x, saved_y));
            }
        }
    }

    restore_taskbar_tab(&app);
    let peek_visible = peek
        .as_ref()
        .and_then(|p| p.is_visible().ok())
        .unwrap_or(false);
    crate::diag::log(
        "peek_expand_done",
        &format!(
            "main_visible={} peek_visible={peek_visible}",
            main.is_visible().unwrap_or(false),
        ),
    );
    // 展开已完整成功：清空保存的主窗口位置，避免旧坐标残留到下一次收起/托盘复位。
    let _ = state.take_saved_main_pos();
    *phase = PeekPhase::Normal;
    Ok(())
}

#[cfg(test)]
mod tests;
