//! 无贴靠的自绘 resize 循环与顶边 clamp。

use windows::core::PCWSTR;
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetCapture, ReleaseCapture, SetCapture, VK_ESCAPE,
};
use windows::Win32::UI::WindowsAndMessaging::*;

use super::drag::{clamp_window_top, is_left_button_down, top_limit_for_window};
use super::hit_test::{is_resize_hit, resize_cursor_id};
use super::ORIGINAL_WNDPROC;

/// resize 顶边限制（纯函数）：入参/返回为 `(left, top, right, bottom)`。
/// 当 `top < limit_top` 时把顶边 clamp 到 `limit_top`（高度随之缩短）；
/// 若 clamp 后高度不足 `min_h`，保持顶边不变并把底边下推到 `top + min_h`，
/// 保证结果既不超过顶边限制、也不小于最小高度。
pub(super) fn clamp_rect_top(
    rect: (i32, i32, i32, i32),
    limit_top: i32,
    min_h: i32,
) -> (i32, i32, i32, i32) {
    let (left, top, right, bottom) = rect;
    if top >= limit_top {
        return rect;
    }
    let top = clamp_window_top(top, limit_top);
    let bottom = bottom.max(top.saturating_add(min_h.max(1)));
    (left, top, right, bottom)
}

/// 自定义拖边 resize 循环：按命中边/角与光标位移计算新外框，SetWindowPos 应用；
/// 最小尺寸取自 `WM_GETMINMAXINFO`（跟随 JS 的 `setMinSize`：展开 460×560，折叠 460×44）。
pub(super) unsafe fn run_resize_loop(hwnd: HWND, hit: u32) {
    if !is_resize_hit(hit) || !is_left_button_down() {
        return;
    }
    let mut start = POINT::default();
    let mut rect = RECT::default();
    if GetCursorPos(&mut start).is_err() || GetWindowRect(hwnd, &mut rect).is_err() {
        return;
    }

    let mut minmax: MINMAXINFO = std::mem::zeroed();
    SendMessageW(
        hwnd,
        WM_GETMINMAXINFO,
        None,
        Some(LPARAM(&mut minmax as *mut _ as isize)),
    );
    let min_w = minmax.ptMinTrackSize.x.max(1);
    let min_h = minmax.ptMinTrackSize.y.max(1);

    // HT* 是命中区枚举值（不是位掩码），先归一为四条边方向。
    let (edge_left, edge_right, edge_top, edge_bottom) = match hit {
        HTLEFT => (true, false, false, false),
        HTRIGHT => (false, true, false, false),
        HTTOP => (false, false, true, false),
        HTBOTTOM => (false, false, false, true),
        HTTOPLEFT => (true, false, true, false),
        HTTOPRIGHT => (false, true, true, false),
        HTBOTTOMLEFT => (true, false, false, true),
        HTBOTTOMRIGHT => (false, true, false, true),
        _ => return,
    };

    // 与系统 resize loop / run_drag_loop 一致：进入/退出时向原 WndProc 发
    // WM_ENTERSIZEMOVE / WM_EXITSIZEMOVE（tao 维护 MARKER_IN_SIZE_MOVE）。
    let orig = ORIGINAL_WNDPROC.get().copied();
    if let Some(proc_) = orig {
        let _ = CallWindowProcW(proc_, hwnd, WM_ENTERSIZEMOVE, WPARAM(0), LPARAM(0));
    }
    SetCapture(hwnd);
    // 拖拽 resize 期间保持对应的缩放光标：进入循环先设一次，循环内每次消息处理/
    // SetWindowPos 后再设一次，避免 capture 期间被 tao/DefWindowProc 改回箭头。
    let resize_cursor =
        resize_cursor_id(hit).and_then(|id| LoadCursorW(None, PCWSTR(id as *const u16)).ok());
    if let Some(cursor) = resize_cursor {
        let _ = SetCursor(Some(cursor));
    }

    let mut cancelled = false;
    let mut last = (rect.left, rect.top, rect.right, rect.bottom);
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
            cancelled = true;
            break;
        }
        let _ = TranslateMessage(&msg);
        DispatchMessageW(&msg);
        if let Some(cursor) = resize_cursor {
            let _ = SetCursor(Some(cursor));
        }

        let mut cursor = POINT::default();
        if GetCursorPos(&mut cursor).is_ok() {
            let dx = cursor.x - start.x;
            let dy = cursor.y - start.y;
            let mut left = rect.left;
            let mut top = rect.top;
            let mut right = rect.right;
            let mut bottom = rect.bottom;
            if edge_left {
                left = (rect.left + dx).min(right - min_w);
            }
            if edge_right {
                right = (rect.right + dx).max(left + min_w);
            }
            if edge_top {
                top = (rect.top + dy).min(bottom - min_h);
            }
            if edge_bottom {
                bottom = (rect.bottom + dy).max(top + min_h);
            }
            // 顶边不允许超过窗口所在显示器的工作区顶部（每帧按当前位置重取）；
            // 若 clamp 后高度不足最小高度，由 clamp_rect_top 把底边下推到 top + min_h。
            (left, top, right, bottom) = clamp_rect_top(
                (left, top, right, bottom),
                top_limit_for_window(hwnd),
                min_h,
            );
            if (left, top, right, bottom) != last {
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    left,
                    top,
                    right - left,
                    bottom - top,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
                last = (left, top, right, bottom);
                if let Some(cursor) = resize_cursor {
                    let _ = SetCursor(Some(cursor));
                }
            }
        }
    }

    if cancelled {
        let _ = SetWindowPos(
            hwnd,
            None,
            rect.left,
            rect.top,
            rect.right - rect.left,
            rect.bottom - rect.top,
            SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
    if GetCapture() == hwnd {
        let _ = ReleaseCapture();
    }
    if let Some(proc_) = orig {
        let _ = CallWindowProcW(proc_, hwnd, WM_EXITSIZEMOVE, WPARAM(0), LPARAM(0));
    }
}
