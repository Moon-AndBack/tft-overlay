//! 无贴靠的自绘拖动循环、鼠标状态与顶边限制。

use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetCapture, ReleaseCapture, SetCapture, VK_ESCAPE, VK_LBUTTON,
};
use windows::Win32::UI::WindowsAndMessaging::*;

use super::ORIGINAL_WNDPROC;

#[inline]
pub(super) unsafe fn is_left_button_down() -> bool {
    (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0
}

/// 顶边限制（纯函数）：返回不低于 `limit_top` 的顶边坐标（x 不变，拖到顶就停住）。
pub(super) fn clamp_window_top(new_top: i32, limit_top: i32) -> i32 {
    new_top.max(limit_top)
}

/// 从显示器信息中挑选顶边上限（纯函数）：工作区 `rcWork` 非空时取 `rcWork.top`，
/// 否则退回 `rcMonitor.top`。
pub(super) fn pick_top_limit(work: RECT, monitor: RECT) -> i32 {
    if work.right > work.left && work.bottom > work.top {
        work.top
    } else {
        monitor.top
    }
}

/// 取窗口所在显示器允许的最高顶边（工作区顶部；`rcWork` 异常时退回 `rcMonitor.top`）。
/// 每次调用都按窗口当前位置重新选择显示器（MONITOR_DEFAULTTONEAREST），跨显示器时上限跟随；
/// 显示器信息不可用时返回 `i32::MIN`（等效不限制）。
pub(super) unsafe fn top_limit_for_window(hwnd: HWND) -> i32 {
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
    if monitor.is_invalid() {
        return i32::MIN;
    }
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if !GetMonitorInfoW(monitor, &mut info).as_bool() {
        return i32::MIN;
    }
    pick_top_limit(info.rcWork, info.rcMonitor)
}

/// 自定义拖动循环：替代系统标题栏 move loop，不触发 Aero Snap。
/// 进入前 tao 的 `handle_os_dragging` 已把内部 `dragging` 置 true 并投递
/// `WM_NCLBUTTONDOWN(HTCAPTION)`；结束时通过向原 WndProc 发送 `WM_EXITSIZEMOVE` 复位
/// tao 状态（tao 会顺手投递一条 WM_LBUTTONUP，与系统拖动结束一致），下次拖动才能生效。
pub(super) unsafe fn run_drag_loop(hwnd: HWND) {
    let Some(orig) = ORIGINAL_WNDPROC.get().copied() else {
        return;
    };
    if !is_left_button_down() {
        let _ = CallWindowProcW(orig, hwnd, WM_EXITSIZEMOVE, WPARAM(0), LPARAM(0));
        return;
    }
    let mut start = POINT::default();
    let mut rect = RECT::default();
    if GetCursorPos(&mut start).is_err() || GetWindowRect(hwnd, &mut rect).is_err() {
        let _ = CallWindowProcW(orig, hwnd, WM_EXITSIZEMOVE, WPARAM(0), LPARAM(0));
        return;
    }

    let _ = CallWindowProcW(orig, hwnd, WM_ENTERSIZEMOVE, WPARAM(0), LPARAM(0));
    SetCapture(hwnd);

    let mut cancelled = false;
    loop {
        if !is_left_button_down() || GetCapture() != hwnd {
            break;
        }
        let mut msg = MSG::default();
        let ret = GetMessageW(&mut msg, None, 0, 0);
        if ret.0 <= 0 {
            if ret.0 == 0 {
                PostQuitMessage(msg.wParam.0 as i32);
            }
            break;
        }
        if msg.message == WM_LBUTTONUP {
            break;
        }
        if (msg.message == WM_KEYDOWN || msg.message == WM_SYSKEYDOWN)
            && msg.wParam.0 == VK_ESCAPE.0 as usize
        {
            cancelled = true;
            break;
        }
        if msg.message == WM_CAPTURECHANGED && msg.hwnd == hwnd {
            break;
        }
        let _ = TranslateMessage(&msg);
        DispatchMessageW(&msg);

        let mut cursor = POINT::default();
        if GetCursorPos(&mut cursor).is_ok() {
            let dx = cursor.x - start.x;
            let dy = cursor.y - start.y;
            if dx != 0 || dy != 0 {
                // 顶边不允许超过窗口所在显示器的工作区顶部（每帧按当前位置重取）。
                let new_y = clamp_window_top(rect.top + dy, top_limit_for_window(hwnd));
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    rect.left + dx,
                    new_y,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                );
            }
        }
    }

    if cancelled {
        let _ = SetWindowPos(
            hwnd,
            None,
            rect.left,
            rect.top,
            0,
            0,
            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
    if GetCapture() == hwnd {
        let _ = ReleaseCapture();
    }
    let _ = CallWindowProcW(orig, hwnd, WM_EXITSIZEMOVE, WPARAM(0), LPARAM(0));
}
