//! snap_guard 纯函数单元测试（命中带 / 光标映射 / 顶边限制）。

use windows::Win32::Foundation::RECT;
use windows::Win32::UI::WindowsAndMessaging::{
    HTBOTTOM, HTBOTTOMLEFT, HTBOTTOMRIGHT, HTCAPTION, HTCLIENT, HTLEFT, HTRIGHT, HTTOP, HTTOPLEFT,
    HTTOPRIGHT, IDC_SIZENESW, IDC_SIZENS, IDC_SIZENWSE, IDC_SIZEWE,
};

use super::drag::{clamp_window_top, pick_top_limit};
use super::hit_test::{resize_cursor_id, resize_hit_in_rect};
use super::resize::clamp_rect_top;
use super::{normalize_window_exstyle, normalize_window_style, style_changed_needs_replay};

#[test]
fn normalize_window_style_strips_only_sizebox_and_maximizebox() {
    use windows::Win32::UI::WindowsAndMessaging::{
        WS_BORDER, WS_CAPTION, WS_CLIPSIBLINGS, WS_DLGFRAME, WS_MAXIMIZEBOX, WS_MINIMIZEBOX,
        WS_POPUP, WS_SYSMENU, WS_THICKFRAME, WS_VISIBLE,
    };

    let kept_caption_bits = WS_CAPTION.0 | WS_BORDER.0 | WS_DLGFRAME.0 | WS_MINIMIZEBOX.0;
    let stripped_bits = WS_THICKFRAME.0 | WS_MAXIMIZEBOX.0;
    let decorated =
        kept_caption_bits | stripped_bits | WS_SYSMENU.0 | WS_CLIPSIBLINGS.0 | WS_VISIBLE.0;
    let normalized = normalize_window_style(decorated);
    // caption/border/dlgframe/minimizebox 等保留，只剥离 sizebox(thickframe)/maximizebox。
    assert_eq!(normalized & kept_caption_bits, kept_caption_bits);
    assert_eq!(normalized & stripped_bits, 0);
    // 不补 WS_POPUP。
    assert_eq!(normalized & WS_POPUP.0, 0);
    // 其它样式位（SYSMENU / CLIPSIBLINGS / VISIBLE）原样保留。
    assert_eq!(normalized, decorated & !stripped_bits);
    assert_ne!(normalized & WS_SYSMENU.0, 0);
    assert_ne!(normalized & WS_CLIPSIBLINGS.0, 0);
    assert_ne!(normalized & WS_VISIBLE.0, 0);
    // 幂等：已规范化后保持不变。
    assert_eq!(normalize_window_style(normalized), normalized);
    // 仅 caption 的窗口原样保留（不转成 WS_POPUP）。
    assert_eq!(normalize_window_style(WS_CAPTION.0), WS_CAPTION.0);
    // 零样式输入保持为 0（不补 WS_POPUP）。
    assert_eq!(normalize_window_style(0), 0);
}

#[test]
fn normalize_window_exstyle_clears_appwindow_sets_toolwindow_keeps_other_bits() {
    use windows::Win32::UI::WindowsAndMessaging::{
        WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
        WS_EX_TRANSPARENT,
    };

    // APPWINDOW 被清除、TOOLWINDOW 被置上，TOPMOST/LAYERED/TRANSPARENT/NOACTIVATE 原样保留。
    let input = WS_EX_APPWINDOW.0
        | WS_EX_TOPMOST.0
        | WS_EX_LAYERED.0
        | WS_EX_TRANSPARENT.0
        | WS_EX_NOACTIVATE.0;
    let normalized = normalize_window_exstyle(input);
    assert_eq!(normalized & WS_EX_APPWINDOW.0, 0);
    assert_ne!(normalized & WS_EX_TOOLWINDOW.0, 0);
    assert_ne!(normalized & WS_EX_TOPMOST.0, 0);
    assert_ne!(normalized & WS_EX_LAYERED.0, 0);
    assert_ne!(normalized & WS_EX_TRANSPARENT.0, 0);
    assert_ne!(normalized & WS_EX_NOACTIVATE.0, 0);
    assert_eq!(
        normalized,
        (input & !WS_EX_APPWINDOW.0) | WS_EX_TOOLWINDOW.0
    );
    // 幂等；仅有 APPWINDOW 时结果恰为 TOOLWINDOW；已规范化时原样保留。
    assert_eq!(normalize_window_exstyle(normalized), normalized);
    assert_eq!(
        normalize_window_exstyle(WS_EX_APPWINDOW.0),
        WS_EX_TOOLWINDOW.0
    );
    assert_eq!(
        normalize_window_exstyle(WS_EX_TOOLWINDOW.0),
        WS_EX_TOOLWINDOW.0
    );
}

#[test]
fn show_window_and_destroy_handling_schedule_taskbar_tab_and_cleanup() {
    const SOURCE: &str = include_str!("mod.rs");
    let show = SOURCE
        .find("WM_SHOWWINDOW =>")
        .expect("应处理 WM_SHOWWINDOW");
    let timer = SOURCE.find("WM_TIMER =>").expect("应处理 WM_TIMER");
    let show_body = &SOURCE[show..timer];
    assert!(
        show_body.contains("schedule_taskbar_tab"),
        "WM_SHOWWINDOW 显示时应安排延迟 AddTab"
    );
    assert!(show_body.contains("wm_showwindow"), "应写显示诊断日志");
    let destroy = SOURCE.find("WM_NCDESTROY =>").expect("应处理 WM_NCDESTROY");
    let destroy_body = &SOURCE[destroy..];
    assert!(destroy_body.contains("KillTimer"), "销毁时应清理重试定时器");
    assert!(
        destroy_body.contains("REPLAY_PENDING"),
        "销毁时应复位延迟重放状态"
    );
}

#[test]
fn style_changed_replay_decision_covers_style_and_exstyle_changes() {
    use windows::Win32::UI::WindowsAndMessaging::{GWL_EXSTYLE, GWL_ID, GWL_STYLE};

    // 任意 non-null 的 GWL_STYLE / GWL_EXSTYLE 变化都要重放（不看样式是否需要纠正）。
    assert!(style_changed_needs_replay(GWL_STYLE.0, 1));
    assert!(style_changed_needs_replay(GWL_EXSTYLE.0, 1));
    // 其它索引（如 GWL_ID）或空指针不触发。
    assert!(!style_changed_needs_replay(GWL_ID.0, 1));
    assert!(!style_changed_needs_replay(GWL_STYLE.0, 0));
    assert!(!style_changed_needs_replay(GWL_EXSTYLE.0, 0));
}

fn rect(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
    RECT {
        left,
        top,
        right,
        bottom,
    }
}

#[test]
fn resize_hit_prefers_corners_then_edges() {
    // 420 x 560 外框，96 DPI 边缘带 8px（SM_CXSIZEFRAME 4 + SM_CXPADDEDBORDER 4）
    let r = rect(100, 100, 520, 660);
    assert_eq!(resize_hit_in_rect(r, 100, 100, 8, 8), Some(HTTOPLEFT));
    assert_eq!(resize_hit_in_rect(r, 107, 107, 8, 8), Some(HTTOPLEFT));
    assert_eq!(resize_hit_in_rect(r, 512, 100, 8, 8), Some(HTTOPRIGHT));
    assert_eq!(resize_hit_in_rect(r, 100, 652, 8, 8), Some(HTBOTTOMLEFT));
    assert_eq!(resize_hit_in_rect(r, 519, 659, 8, 8), Some(HTBOTTOMRIGHT));
    assert_eq!(resize_hit_in_rect(r, 100, 300, 8, 8), Some(HTLEFT));
    assert_eq!(resize_hit_in_rect(r, 519, 300, 8, 8), Some(HTRIGHT));
    assert_eq!(resize_hit_in_rect(r, 310, 100, 8, 8), Some(HTTOP));
    assert_eq!(resize_hit_in_rect(r, 310, 659, 8, 8), Some(HTBOTTOM));
    // 边缘带内侧（left+8 / bottom-8）不再算边框
    assert_eq!(resize_hit_in_rect(r, 108, 300, 8, 8), None);
    assert_eq!(resize_hit_in_rect(r, 310, 651, 8, 8), None);
    // 中心与窗口外
    assert_eq!(resize_hit_in_rect(r, 310, 300, 8, 8), None);
    assert_eq!(resize_hit_in_rect(r, 99, 300, 8, 8), None);
    assert_eq!(resize_hit_in_rect(r, 310, 660, 8, 8), None);
}

#[test]
fn resize_hit_handles_collapsed_and_tiny_windows() {
    // 折叠态外框约 420 x 53（44 客户区 + 顶部 inset 1 + 底部 frame 8）
    let collapsed = rect(0, 0, 420, 53);
    assert_eq!(resize_hit_in_rect(collapsed, 210, 0, 8, 8), Some(HTTOP));
    assert_eq!(resize_hit_in_rect(collapsed, 210, 52, 8, 8), Some(HTBOTTOM));
    assert_eq!(resize_hit_in_rect(collapsed, 4, 26, 8, 8), Some(HTLEFT));
    assert_eq!(resize_hit_in_rect(collapsed, 210, 26, 8, 8), None);
    // 比两倍边框带还小的窗口：边框带收窄到一半，四角/边仍能命中
    let tiny = rect(0, 0, 10, 10);
    assert_eq!(resize_hit_in_rect(tiny, 0, 0, 8, 8), Some(HTTOPLEFT));
    assert_eq!(resize_hit_in_rect(tiny, 9, 0, 8, 8), Some(HTTOPRIGHT));
    assert_eq!(resize_hit_in_rect(tiny, 0, 9, 8, 8), Some(HTBOTTOMLEFT));
    assert_eq!(resize_hit_in_rect(tiny, 9, 9, 8, 8), Some(HTBOTTOMRIGHT));
}

#[test]
fn resize_cursor_id_maps_eight_resize_hits_and_rejects_others() {
    assert_eq!(resize_cursor_id(HTLEFT), Some(IDC_SIZEWE.0 as usize));
    assert_eq!(resize_cursor_id(HTRIGHT), Some(IDC_SIZEWE.0 as usize));
    assert_eq!(resize_cursor_id(HTTOP), Some(IDC_SIZENS.0 as usize));
    assert_eq!(resize_cursor_id(HTBOTTOM), Some(IDC_SIZENS.0 as usize));
    assert_eq!(resize_cursor_id(HTTOPLEFT), Some(IDC_SIZENWSE.0 as usize));
    assert_eq!(
        resize_cursor_id(HTBOTTOMRIGHT),
        Some(IDC_SIZENWSE.0 as usize)
    );
    assert_eq!(resize_cursor_id(HTTOPRIGHT), Some(IDC_SIZENESW.0 as usize));
    assert_eq!(
        resize_cursor_id(HTBOTTOMLEFT),
        Some(IDC_SIZENESW.0 as usize)
    );
    // 非缩放命中码（客户区/标题栏等）不接管光标，交回原 WndProc/DefWindowProc
    assert_eq!(resize_cursor_id(HTCLIENT), None);
    assert_eq!(resize_cursor_id(HTCAPTION), None);
}

#[test]
fn clamp_window_top_stops_at_or_below_limit() {
    // 顶边低于限制（窗口在下方）：保持原值
    assert_eq!(clamp_window_top(120, 0), 120);
    // 等于限制：保持
    assert_eq!(clamp_window_top(40, 40), 40);
    // 越过限制：clamp 到 limit（含 0 与负值边界）
    assert_eq!(clamp_window_top(-1, 0), 0);
    assert_eq!(clamp_window_top(-200, 0), 0);
    assert_eq!(clamp_window_top(-1, 40), 40);
    assert_eq!(clamp_window_top(-1200, -1080), -1080);
    // 上方显示器（负坐标）上沿继续上拖：同样按所在显示器 limit 截住
    assert_eq!(clamp_window_top(-1200, -1032), -1032);
    // 极值兜底：limit 为 i32::MIN 时等效不限制
    assert_eq!(clamp_window_top(-500, i32::MIN), -500);
}

#[test]
fn clamp_rect_top_keeps_min_height() {
    // 未越过顶边：rect 原样返回
    let r = (100, 100, 520, 660);
    assert_eq!(clamp_rect_top(r, 0, 560), r);
    // 刚好等于顶边：原样返回
    let r = (100, 0, 520, 560);
    assert_eq!(clamp_rect_top(r, 0, 560), r);
    // 向上越过顶边且高度仍足够：只 clamp top，bottom 不变（高度缩短）
    assert_eq!(
        clamp_rect_top((100, -50, 520, 700), 0, 560),
        (100, 0, 520, 700)
    );
    // clamp 后高度不足最小高度：top 固定在 limit，bottom 下推到 top + min_h
    assert_eq!(
        clamp_rect_top((100, -80, 520, 500), 0, 560),
        (100, 0, 520, 560)
    );
    // 仅差 1px 触及最小高度边界
    assert_eq!(
        clamp_rect_top((10, 39, 430, 599), 40, 560),
        (10, 40, 430, 600)
    );
    // 负坐标显示器（位于主屏上方，limit = -1080）
    assert_eq!(
        clamp_rect_top((0, -900, 420, -340), -1080, 560),
        (0, -900, 420, -340)
    );
    assert_eq!(
        clamp_rect_top((0, -1200, 420, -640), -1080, 560),
        (0, -1080, 420, -520)
    );
    // limit 为 i32::MIN 时等效不限制
    let r = (0, -32000, 420, -31000);
    assert_eq!(clamp_rect_top(r, i32::MIN, 560), r);
}

#[test]
fn pick_top_limit_prefers_valid_work_area() {
    let monitor = rect(0, -1080, 1920, 0);
    // 正常：任务栏在底部，rcWork.top 比 rcMonitor.top 大
    assert_eq!(pick_top_limit(rect(0, -1032, 1920, 0), monitor), -1032);
    // 正常：工作区与显示器等大
    assert_eq!(pick_top_limit(monitor, monitor), -1080);
    // rcWork 异常（全零 / 高度为零 / 反向 / 宽度为零）：退回 rcMonitor.top
    assert_eq!(pick_top_limit(rect(0, 0, 0, 0), monitor), -1080);
    assert_eq!(pick_top_limit(rect(0, 100, 1920, 100), monitor), -1080);
    assert_eq!(pick_top_limit(rect(500, -1000, 100, 0), monitor), -1080);
    assert_eq!(pick_top_limit(rect(0, -1000, 0, 0), monitor), -1080);
}
