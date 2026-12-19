//! 弹出层表面规范化（`peek` 指示条与 `tray-menu` 自绘菜单共用）。
//!
//! 两个窗口都以 `transparent(true)` + `no_redirection_bitmap(true)` 创建：WebView2 输出
//! per-pixel alpha，CSS 圆角由合成器直接抗锯齿绘制（peek 的「上直底圆」与 tray-menu 的
//! 四角圆角均由前端 CSS 决定）。不再做 GDI 区域裁剪，也不再重放空区域 blur-behind。
//! tao 每次 `show`/`hide`/`set_always_on_top` 都会重写 `GWL_STYLE`/`GWL_EXSTYLE` 并
//! `SWP_FRAMECHANGED`（重置 DWM 属性），故创建后与每次状态变化后都必须重新规范化：
//! 强制 `WS_POPUP`/`WS_EX_TOOLWINDOW`、边框色 NONE / 厚度 0、暗色模式、DWM 圆角偏好
//! `DWMWCP_DONOTROUND`（`ROUND` 会画无法清除的 1px 圆角亮线）。不设 NC 策略。

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::WebviewWindow;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_USE_IMMERSIVE_DARK_MODE,
    DWMWA_VISIBLE_FRAME_BORDER_THICKNESS, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND,
    DWM_WINDOW_CORNER_PREFERENCE,
};
use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, GWL_STYLE, STYLESTRUCT,
    SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WM_NCDESTROY,
    WM_STYLECHANGED, WM_STYLECHANGING, WS_CLIPCHILDREN, WS_CLIPSIBLINGS, WS_EX_APPWINDOW,
    WS_EX_CLIENTEDGE, WS_EX_DLGMODALFRAME, WS_EX_STATICEDGE, WS_EX_TOOLWINDOW, WS_EX_WINDOWEDGE,
    WS_POPUP, WS_VISIBLE,
};

/// 弹出层 `GWL_STYLE` 白名单：仅弹出式/可见/裁剪位；不含 `WS_DISABLED`（否则收不到鼠标事件）。
pub(crate) const POPUP_KEEP_STYLE_BITS: u32 =
    WS_POPUP.0 | WS_VISIBLE.0 | WS_CLIPSIBLINGS.0 | WS_CLIPCHILDREN.0;
/// 从 `GWL_EXSTYLE` 剥离任务栏（APPWINDOW）与边框类位；TOOLWINDOW/TOPMOST/LAYERED/
/// NOREDIRECTIONBITMAP 保留。
pub(crate) const POPUP_STRIP_EXSTYLE_BITS: u32 = WS_EX_APPWINDOW.0
    | WS_EX_WINDOWEDGE.0
    | WS_EX_CLIENTEDGE.0
    | WS_EX_DLGMODALFRAME.0
    | WS_EX_STATICEDGE.0;

pub(crate) fn normalize_popup_style(style: u32) -> u32 {
    (style & POPUP_KEEP_STYLE_BITS) | WS_POPUP.0
}

pub(crate) fn normalize_popup_exstyle(ex_style: u32) -> u32 {
    (ex_style & !POPUP_STRIP_EXSTYLE_BITS) | WS_EX_TOOLWINDOW.0
}

fn result_text<T>(result: windows::core::Result<T>) -> String {
    result.map_or_else(|err| format!("0x{:08X}", err.code().0), |_| "ok".into())
}

unsafe fn set_dwm_attr<T>(
    hwnd: HWND,
    id: windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE,
    value: &T,
) -> windows::core::Result<()> {
    DwmSetWindowAttribute(
        hwnd,
        id,
        value as *const T as *const std::ffi::c_void,
        std::mem::size_of_val(value) as u32,
    )
}

/// 样式/SWP_FRAMECHANGED 之后应用 DWM 属性：边框色 NONE / 厚度 0、暗色模式、
/// `DWMWCP_DONOTROUND`（避免 DWM 给无边框 popup 画 1px 圆角亮线）；不做区域裁剪与
/// blur-behind 重放，圆角由 WebView2 合成。
fn apply_popup_dwm_attributes(hwnd: HWND) {
    let border_color: u32 = DWMWA_COLOR_NONE;
    let border_thickness: u32 = 0;
    let dark_mode: i32 = 1;
    let corner: DWM_WINDOW_CORNER_PREFERENCE = DWMWCP_DONOTROUND;
    unsafe {
        let border = set_dwm_attr(hwnd, DWMWA_BORDER_COLOR, &border_color);
        let thickness = set_dwm_attr(
            hwnd,
            DWMWA_VISIBLE_FRAME_BORDER_THICKNESS,
            &border_thickness,
        );
        let dark = set_dwm_attr(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark_mode);
        let corner_res = set_dwm_attr(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &corner);
        crate::diag::log(
            "popup_dwm",
            &format!(
                "hwnd=0x{:X} border={} thickness={} dark={} corner={}",
                hwnd.0 as usize,
                result_text(border),
                result_text(thickness),
                result_text(dark),
                result_text(corner_res)
            ),
        );
    }
}

const POPUP_SUBCLASS_ID: usize = 0x504F_5055; // "POPU"，避开 wry/tauri 的子类 id
static POPUP_NORMALIZING_STYLE: AtomicBool = AtomicBool::new(false);

/// 写回规范化后的 `GWL_STYLE`/`GWL_EXSTYLE`（带重入保护），返回是否有改动。
unsafe fn normalize_popup_window_styles(hwnd: HWND) -> bool {
    if POPUP_NORMALIZING_STYLE.swap(true, Ordering::SeqCst) {
        return false;
    }
    let (style, ex_style) = popup_styles(hwnd);
    let normalized = normalize_popup_style(style);
    let mut changed = normalized != style;
    if changed {
        SetWindowLongPtrW(hwnd, GWL_STYLE, normalized as isize);
    }
    let normalized_ex = normalize_popup_exstyle(ex_style);
    if normalized_ex != ex_style {
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, normalized_ex as isize);
        changed = true;
    }
    POPUP_NORMALIZING_STYLE.store(false, Ordering::SeqCst);
    changed
}

unsafe fn popup_styles(hwnd: HWND) -> (u32, u32) {
    (
        GetWindowLongPtrW(hwnd, GWL_STYLE) as u32,
        GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32,
    )
}

/// 统一触发 SWP_FRAMECHANGED（不移动/缩放/改 Z 序/激活）。
unsafe fn force_popup_framechanged(hwnd: HWND) {
    let _ = SetWindowPos(
        hwnd,
        None,
        0,
        0,
        0,
        0,
        SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
    );
}

/// 弹出层常驻子类：STYLECHANGING 规范化 styleNew，STYLECHANGED 复查纠正并重放 DWM 属性。
unsafe extern "system" fn popup_subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    _data: usize,
) -> LRESULT {
    match msg {
        WM_NCDESTROY => {
            let _ = RemoveWindowSubclass(hwnd, Some(popup_subclass_proc), POPUP_SUBCLASS_ID);
        }
        WM_STYLECHANGING if lparam.0 != 0 => {
            let styles = &mut *(lparam.0 as *mut STYLESTRUCT);
            let which = wparam.0 as i32;
            if which == GWL_STYLE.0 {
                styles.styleNew = normalize_popup_style(styles.styleNew);
            } else if which == GWL_EXSTYLE.0 {
                styles.styleNew = normalize_popup_exstyle(styles.styleNew);
            }
        }
        WM_STYLECHANGED if lparam.0 != 0 && !POPUP_NORMALIZING_STYLE.load(Ordering::SeqCst) => {
            let which = wparam.0 as i32;
            if which == GWL_STYLE.0 || which == GWL_EXSTYLE.0 {
                let styles = &*(lparam.0 as *const STYLESTRUCT);
                let needs_fix = if which == GWL_STYLE.0 {
                    styles.styleNew != normalize_popup_style(styles.styleNew)
                } else {
                    styles.styleNew != normalize_popup_exstyle(styles.styleNew)
                };
                if needs_fix {
                    crate::diag::log(
                        "popup_style_fix",
                        &format!("hwnd=0x{:X} which={which}", hwnd.0 as usize),
                    );
                    let _ = normalize_popup_window_styles(hwnd);
                    force_popup_framechanged(hwnd);
                }
                apply_popup_dwm_attributes(hwnd);
            }
        }
        _ => {}
    }
    DefSubclassProc(hwnd, msg, wparam, lparam)
}

pub(crate) fn install_popup_subclass(hwnd: HWND) {
    unsafe {
        let _ = SetWindowSubclass(hwnd, Some(popup_subclass_proc), POPUP_SUBCLASS_ID, 0);
    }
}

/// 规范化样式 -> SWP_FRAMECHANGED -> DWM 属性（幂等，失败安静忽略）。
fn apply_popup_native_style(hwnd: HWND) {
    let (style_before, ex_before) = unsafe { popup_styles(hwnd) };
    let changed = unsafe {
        let changed = normalize_popup_window_styles(hwnd);
        force_popup_framechanged(hwnd);
        changed
    };
    let (style_after, ex_after) = unsafe { popup_styles(hwnd) };
    crate::diag::log(
        "popup_reapply",
        &format!(
            "hwnd=0x{:X} style=0x{style_before:08X}->0x{style_after:08X} ex=0x{ex_before:08X}->0x{ex_after:08X} changed={changed}",
            hwnd.0 as usize
        ),
    );
    apply_popup_dwm_attributes(hwnd);
}

pub(crate) fn reapply_popup_native_style(window: &WebviewWindow) {
    match window.hwnd() {
        Ok(hwnd) => apply_popup_native_style(hwnd),
        Err(err) => {
            crate::diag::log(
                "popup_hwnd_fail",
                &format!("label={} err={err}", window.label()),
            );
            eprintln!(
                "[popup_surface] 获取弹出层窗口 {} HWND 失败，跳过原生样式规范化: {err}",
                window.label()
            );
        }
    }
}

pub(crate) fn reapply_popup_hwnd_style(hwnd: HWND) {
    apply_popup_native_style(hwnd);
}
