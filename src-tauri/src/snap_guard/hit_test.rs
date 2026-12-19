//! 缩放命中带计算、缩放光标映射与 lParam 坐标解析。

use windows::core::PCWSTR;
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetWindowRect, LoadCursorW, SetCursor, HTBOTTOM, HTBOTTOMLEFT, HTBOTTOMRIGHT,
    HTLEFT, HTRIGHT, HTTOP, HTTOPLEFT, HTTOPRIGHT, IDC_SIZENESW, IDC_SIZENS, IDC_SIZENWSE,
    IDC_SIZEWE, SM_CXPADDEDBORDER, SM_CXSIZEFRAME,
};

/// 缩放命中带的边宽：与 tao 的 undecorated 阴影外框 insets 一致
/// （`tao/platform_impl/windows/util.rs::get_frame_thickness` = SM_CXSIZEFRAME + SM_CXPADDEDBORDER，
/// 96 DPI 下 4+4 = 8px，随 DPI 缩放）。它正好等于窗口外框与客户区之间的 NCC 条带宽度，
/// 主窗口能收到 WM_NCHITTEST 的点（NCC 条带）全部落在带内，不留无法命中的死角。
pub(super) unsafe fn resize_frame_metrics(hwnd: HWND) -> (i32, i32) {
    let dpi_raw = GetDpiForWindow(hwnd);
    let dpi = if dpi_raw == 0 { 96 } else { dpi_raw };
    let frame = (GetSystemMetricsForDpi(SM_CXSIZEFRAME, dpi)
        + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi))
    .max(1);
    (frame, frame)
}

/// 以窗口（或 overlay 子窗口）屏幕矩形为基准的边角命中（纯函数）：
/// 点在矩形内且落在 `border_x`/`border_y` 边缘带内时，四角优先返回 HTTOPLEFT/HTTOPRIGHT/
/// HTBOTTOMLEFT/HTBOTTOMRIGHT，其次四边 HTLEFT/HTRIGHT/HTTOP/HTBOTTOM；中间与矩形外返回 None。
pub(super) fn resize_hit_in_rect(
    rect: RECT,
    cx: i32,
    cy: i32,
    border_x: i32,
    border_y: i32,
) -> Option<u32> {
    let width = rect.right - rect.left;
    let height = rect.bottom - rect.top;
    if width <= 0
        || height <= 0
        || cx < rect.left
        || cx >= rect.right
        || cy < rect.top
        || cy >= rect.bottom
    {
        return None;
    }
    // 窗口小于两倍边框带时收窄到一半，避免左右/上下同时命中。
    let bx = border_x.max(1).min((width + 1) / 2);
    let by = border_y.max(1).min((height + 1) / 2);
    let left = cx < rect.left + bx;
    let right = cx >= rect.right - bx;
    let top = cy < rect.top + by;
    let bottom = cy >= rect.bottom - by;
    match (left, right, top, bottom) {
        (true, _, true, _) => Some(HTTOPLEFT),
        (_, true, true, _) => Some(HTTOPRIGHT),
        (true, _, _, true) => Some(HTBOTTOMLEFT),
        (_, true, _, true) => Some(HTBOTTOMRIGHT),
        (true, _, _, _) => Some(HTLEFT),
        (_, true, _, _) => Some(HTRIGHT),
        (_, _, true, _) => Some(HTTOP),
        (_, _, _, true) => Some(HTBOTTOM),
        _ => None,
    }
}

/// Tauri overlay 子窗口（位于客户区，阴影模式下窗口 region 只保留客户区顶部条带）的命中测试：
/// 以子窗口自身屏幕矩形为准；未命中返回 None（调用方按 HTTRANSPARENT 透传）。
pub(super) unsafe fn resize_hit_at(hwnd: HWND, lparam: LPARAM) -> Option<u32> {
    let mut rect = RECT::default();
    if GetWindowRect(hwnd, &mut rect).is_err() {
        return None;
    }
    let (border_x, border_y) = resize_frame_metrics(hwnd);
    resize_hit_in_rect(
        rect,
        get_x_lparam(lparam),
        get_y_lparam(lparam),
        border_x,
        border_y,
    )
}

/// 按当前光标位置对 overlay 子窗口做命中测试（WM_SETCURSOR 用）。
pub(super) unsafe fn resize_hit_at_cursor(hwnd: HWND) -> Option<u32> {
    let mut pt = POINT::default();
    if GetCursorPos(&mut pt).is_err() {
        return None;
    }
    let mut rect = RECT::default();
    if GetWindowRect(hwnd, &mut rect).is_err() {
        return None;
    }
    let (border_x, border_y) = resize_frame_metrics(hwnd);
    resize_hit_in_rect(rect, pt.x, pt.y, border_x, border_y)
}

/// 缩放 HT 码 → 系统光标资源 id（`IDC_*` 指针值转 `usize`）；非缩放命中码返回 None。
pub(super) fn resize_cursor_id(hit: u32) -> Option<usize> {
    let cursor = match hit {
        HTLEFT | HTRIGHT => IDC_SIZEWE,
        HTTOP | HTBOTTOM => IDC_SIZENS,
        HTTOPLEFT | HTBOTTOMRIGHT => IDC_SIZENWSE,
        HTTOPRIGHT | HTBOTTOMLEFT => IDC_SIZENESW,
        _ => return None,
    };
    Some(cursor.0 as usize)
}

/// 按 HT 码加载并设置对应的缩放光标；返回 true 表示已设置（调用方应返回 LRESULT(1)）。
/// 主窗口/overlay 的 WM_SETCURSOR 与 resize 循环共用，保证各处光标一致。
pub(super) unsafe fn set_resize_cursor(hit: u32) -> bool {
    let Some(cursor_id) = resize_cursor_id(hit) else {
        return false;
    };
    if let Ok(cursor) = LoadCursorW(None, PCWSTR(cursor_id as *const u16)) {
        let _ = SetCursor(Some(cursor));
        return true;
    }
    false
}

pub(super) fn is_resize_hit(hit: u32) -> bool {
    matches!(
        hit,
        HTLEFT | HTRIGHT | HTTOP | HTBOTTOM | HTTOPLEFT | HTTOPRIGHT | HTBOTTOMLEFT | HTBOTTOMRIGHT
    )
}

#[inline]
pub(super) fn get_x_lparam(lparam: LPARAM) -> i32 {
    ((lparam.0 as usize) & 0xFFFF) as u16 as i16 as i32
}

#[inline]
pub(super) fn get_y_lparam(lparam: LPARAM) -> i32 {
    (((lparam.0 as usize) >> 16) & 0xFFFF) as u16 as i16 as i32
}
