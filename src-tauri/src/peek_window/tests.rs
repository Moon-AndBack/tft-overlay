use super::*;
use crate::popup_surface::{
    normalize_popup_exstyle, normalize_popup_style, POPUP_KEEP_STYLE_BITS, POPUP_STRIP_EXSTYLE_BITS,
};
use windows::Win32::UI::WindowsAndMessaging::{
    WS_CLIPSIBLINGS, WS_EX_APPWINDOW, WS_EX_CLIENTEDGE, WS_EX_DLGMODALFRAME,
    WS_EX_NOREDIRECTIONBITMAP, WS_EX_STATICEDGE, WS_EX_TOOLWINDOW, WS_EX_WINDOWEDGE, WS_POPUP,
    WS_VISIBLE,
};

#[test]
fn peek_window_does_not_disable_dwm_nc_rendering() {
    // 回归防护（T28）：设置 DWMNCRP_DISABLED 会让经典窗口框架重画浅色标题栏底与窗口标题
    // 「TFT 助手」，透明圆角外露出白边、条底透出变暗标题重影（见 window_chrome.rs 的教训）。
    // peek 窗口不再设置 NC 渲染策略，保持系统默认 USEWINDOWSTYLE。
    for (name, source) in [
        ("peek_window.rs", include_str!("../peek_window.rs")),
        ("popup_surface.rs", include_str!("../popup_surface.rs")),
    ] {
        assert!(
            !source.contains("DWMWA_NCRENDERING_POLICY"),
            "{name} 不应再设置 DWMWA_NCRENDERING_POLICY"
        );
        assert!(
            !source.contains("DWMNCRP_DISABLED"),
            "{name} 不应使用 DWMNCRP_DISABLED"
        );
    }
}

#[test]
fn popup_surface_keeps_border_suppression_attributes() {
    // 外缘亮线仍由边框色 NONE + 可视边框厚度 0 抑制（旧版 Windows 不支持时忽略失败）。
    const SOURCE: &str = include_str!("../popup_surface.rs");
    assert!(SOURCE.contains("DWMWA_BORDER_COLOR"));
    assert!(SOURCE.contains("DWMWA_COLOR_NONE"));
    assert!(SOURCE.contains("DWMWA_VISIBLE_FRAME_BORDER_THICKNESS"));
}

#[test]
fn popup_dwm_attributes_keep_dark_mode_and_donotround_without_blur_or_region() {
    // 回归防护（T33）：保留 DWM 属性（边框色 NONE/厚度 0、暗色、DONOTROUND），
    // 但不再重放 blur-behind、不再做 region 裁剪；圆角由 WebView2 合成抗锯齿。
    const SOURCE: &str = include_str!("../popup_surface.rs");
    let start = SOURCE.find("fn apply_popup_dwm_attributes").unwrap();
    let end = SOURCE[start..]
        .find("\n}\n")
        .map(|offset| start + offset)
        .unwrap();
    let body = &SOURCE[start..end];
    for needle in [
        "DWMWA_BORDER_COLOR",
        "DWMWA_VISIBLE_FRAME_BORDER_THICKNESS",
        "DWMWA_USE_IMMERSIVE_DARK_MODE",
        "DWMWA_WINDOW_CORNER_PREFERENCE",
        "DWMWCP_DONOTROUND",
    ] {
        assert!(
            body.contains(needle),
            "apply_popup_dwm_attributes 应包含 {needle}"
        );
    }
    for forbidden in [
        "DwmEnableBlurBehindWindow",
        "DWM_BB_BLURREGION",
        "DWM_BB_ENABLE",
        "CreateRectRgn",
        "apply_peek_region",
        "SetWindowRgn",
    ] {
        assert!(
            !body.contains(forbidden),
            "apply_popup_dwm_attributes 不应再使用 {forbidden}"
        );
    }
    assert!(
        !body.contains("DWMWCP_ROUND"),
        "弹出层应使用 DWMWCP_DONOTROUND（DWM 圆角画 1px 亮线且 thickness=0 清不掉）"
    );
    assert!(
        !SOURCE.contains("DWMWCP_ROUND"),
        "整个 popup_surface.rs 不应再引用 DWMWCP_ROUND"
    );
}

#[test]
fn popup_windows_do_not_apply_gdi_region_or_blur_behind() {
    // 回归防护（T33）：改用 WS_EX_NOREDIRECTIONBITMAP + WebView2 per-pixel 透明后，
    // peek 与 tray-menu 均不再做 GDI 区域裁剪或空区域 blur-behind 重放，
    // 否则会出现 peek 圆角锯齿与 tray-menu 四角被硬裁成白角。
    for (name, source) in [
        ("peek_window.rs", include_str!("../peek_window.rs")),
        ("popup_surface.rs", include_str!("../popup_surface.rs")),
        ("tray.rs", include_str!("../tray.rs")),
    ] {
        let production = source.split("#[cfg(test)]").next().unwrap_or(source);
        for forbidden in [
            "SetWindowRgn",
            "DwmEnableBlurBehindWindow",
            "DWM_BB_BLURREGION",
            "DWM_BLURBEHIND",
            "CreateRoundRectRgn",
            "CreateRectRgn",
            "CombineRgn",
            "apply_peek_region",
            "mod region;",
            "install_peek_subclass",
            "reapply_peek_native_style",
        ] {
            assert!(
                !production.contains(forbidden),
                "{name} 不应再包含 {forbidden}"
            );
        }
    }
}

#[test]
fn popup_windows_enable_no_redirection_bitmap() {
    // 回归防护（T33）：透明弹出层必须启用 WS_EX_NOREDIRECTIONBITMAP，
    // 由 WebView2 直接合成 per-pixel 透明与前端 CSS 圆角（抗锯齿）。
    for (name, source, marker) in [
        (
            "peek",
            include_str!("../peek_window.rs"),
            "pub fn create_peek_window",
        ),
        (
            "tray-menu",
            include_str!("../tray.rs"),
            "pub fn create_tray_menu_window",
        ),
    ] {
        let production = source.split("#[cfg(test)]").next().unwrap_or(source);
        let start = production
            .find(marker)
            .unwrap_or_else(|| panic!("{name} 应存在窗口创建函数"));
        let end = production[start..]
            .find("\n}\n")
            .map(|offset| start + offset)
            .unwrap_or(production.len());
        let body = &production[start..end];
        assert!(
            body.contains(".no_redirection_bitmap(true)"),
            "{name} 窗口应启用 no_redirection_bitmap(true)"
        );
        assert!(
            body.contains(".transparent(true)"),
            "{name} 窗口应保留 transparent(true)"
        );
        assert!(
            body.contains(".decorations(false)"),
            "{name} 窗口应保留无边框"
        );
    }
}

#[test]
fn popup_subclass_normalizes_styles_without_wm_size_region() {
    const SOURCE: &str = include_str!("../popup_surface.rs");
    let start = SOURCE
        .find("fn popup_subclass_proc")
        .expect("应存在常驻子类过程");
    let end = SOURCE[start..]
        .find("\n}\n")
        .map(|offset| start + offset)
        .unwrap();
    let body = &SOURCE[start..end];
    for needle in [
        "WM_NCDESTROY",
        "WM_STYLECHANGING",
        "WM_STYLECHANGED",
        "RemoveWindowSubclass",
    ] {
        assert!(body.contains(needle), "常驻子类应包含 {needle}");
    }
    for forbidden in ["WM_SIZE", "SIZE_MINIMIZED", "apply_peek_region"] {
        assert!(!body.contains(forbidden), "常驻子类不应再包含 {forbidden}");
    }
}

#[test]
fn popup_style_whitelist_excludes_ws_disabled() {
    use windows::Win32::UI::WindowsAndMessaging::WS_DISABLED;

    assert_eq!(POPUP_KEEP_STYLE_BITS & WS_DISABLED.0, 0);
    let normalized = normalize_popup_style(WS_POPUP.0 | WS_VISIBLE.0 | WS_DISABLED.0);
    assert_eq!(normalized & WS_DISABLED.0, 0);
    assert_eq!(normalized, WS_POPUP.0 | WS_VISIBLE.0);
}

#[test]
fn peek_window_has_empty_title_and_hides_main_before_show() {
    const SOURCE: &str = include_str!("../peek_window.rs");
    assert!(SOURCE.contains(".title(\"\")"));
    assert!(!SOURCE.contains(".title(\"TFT 助手\")"));

    let start = SOURCE.find("pub fn enter_peek").unwrap();
    let end = SOURCE[start..]
        .find("pub fn expand_from_peek")
        .map(|offset| start + offset)
        .unwrap();
    let body = &SOURCE[start..end];
    let hide = body.find("main.hide()").unwrap();
    let show = body.find("peek.show()").unwrap();
    assert!(hide < show, "enter_peek 必须先隐藏 main 再显示 peek");
    assert!(
        body.contains("main.show()"),
        "peek.show 失败需回滚显示 main"
    );
}

#[test]
fn enter_peek_rejects_minimized_main_window_before_hiding() {
    // 回归防护（T31）：最小化后 outerPosition 仍返回恢复位置，贴顶判定可能为真；
    // enter_peek 必须在隐藏主窗口/显示 peek 前检查 is_minimized 并拒绝进入。
    const SOURCE: &str = include_str!("../peek_window.rs");
    let start = SOURCE.find("pub fn enter_peek").unwrap();
    let end = SOURCE[start..]
        .find("pub fn expand_from_peek")
        .map(|offset| start + offset)
        .unwrap();
    let body = &SOURCE[start..end];
    let check = body
        .find("is_minimized()")
        .expect("enter_peek 应检查主窗口最小化状态");
    let hide = body.find("main.hide()").unwrap();
    assert!(check < hide, "最小化检查必须先于 main.hide()");
    assert!(
        body.contains("peek_enter_rejected"),
        "拒绝进入时应记录 diag"
    );
    assert!(body.contains("主窗口已最小化"), "拒绝进入应返回可读错误");
}

#[test]
fn expand_from_peek_unminimizes_offsets_shows_focuses_then_emits() {
    // 回归防护（T31 + 收起/展开动画）：tao 的 set_focus 在 MINIMIZED 时跳过聚焦，
    // show 的 SW_SHOW 也不恢复最小化窗口；expand 顺序：
    // hide peek → unminimize → set_position(top−H) → show → set_focus → emit("peek-expanded")。
    const SOURCE: &str = include_str!("../peek_window.rs");
    let production = SOURCE.split("#[cfg(test)]").next().unwrap_or(SOURCE);
    let start = production.find("pub fn expand_from_peek").unwrap();
    let body = &production[start..];
    let hide_peek = body.find("peek.hide()").expect("expand 应隐藏 peek");
    let minimized_check = body
        .find("is_minimized()")
        .expect("expand 应检查主窗口最小化状态");
    let unminimize = body
        .find("main.unminimize()")
        .expect("expand 应对最小化主窗口调用 unminimize");
    let set_position = body
        .find("main.set_position(")
        .expect("expand 应把主窗口置于 top−H");
    let show = body.find("main.show()").unwrap();
    let focus = body.find("main.set_focus()").unwrap();
    let emit = body
        .find("main.emit(PEEK_EXPANDED_EVENT, ())")
        .expect("expand 应 emit peek-expanded 事件");
    assert!(minimized_check < unminimize);
    assert!(hide_peek < unminimize, "应先隐藏 peek 再展开主窗口");
    assert!(unminimize < show, "unminimize 必须先于 main.show()");
    assert!(set_position < show, "set_position 必须先于 main.show()");
    assert!(show < focus, "main.show() 必须先于 main.set_focus()");
    assert!(focus < emit, "set_focus 后 emit peek-expanded");
    let take_saved = body
        .find("take_saved_main_pos()")
        .expect("expand 成功后应清空 saved_main_pos");
    assert!(emit < take_saved, "清空 saved_main_pos 应在 emit 之后（成功路径）");
    assert!(body.contains("peek_expand_offsets"), "应记录 diag 偏移");
    assert_eq!(PEEK_EXPANDED_EVENT, "peek-expanded");
    assert!(
        SOURCE.contains("use tauri::{"),
        "应经 tauri::Emitter 调用 emit"
    );
    assert!(SOURCE.contains("Emitter"), "应引入 tauri::Emitter trait");
}

#[test]
fn normalize_popup_style_forces_popup_and_strips_caption_bits() {
    use windows::Win32::UI::WindowsAndMessaging::{
        WS_BORDER, WS_CAPTION, WS_DLGFRAME, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_SYSMENU,
        WS_THICKFRAME,
    };

    // 掩码常量校正：WS_SYSMENU=0x00080000；0x0400_0000 实为 WS_CLIPSIBLINGS。
    assert_eq!(WS_SYSMENU.0, 0x0008_0000);
    assert_eq!(WS_CLIPSIBLINGS.0, 0x0400_0000);
    assert_eq!(WS_VISIBLE.0, 0x1000_0000);

    // tao apply_diff 的完整样式（含 WS_CAPTION|WS_CLIPSIBLINGS|WS_SYSMENU）。
    let tao_undecorated = WS_CAPTION.0
        | WS_BORDER.0
        | WS_DLGFRAME.0
        | WS_THICKFRAME.0
        | WS_MINIMIZEBOX.0
        | WS_MAXIMIZEBOX.0
        | WS_SYSMENU.0
        | WS_CLIPSIBLINGS.0
        | WS_VISIBLE.0;

    let normalized = normalize_popup_style(tao_undecorated);
    assert_eq!(normalized, WS_POPUP.0 | WS_CLIPSIBLINGS.0 | WS_VISIBLE.0);
    for stripped in [
        WS_CAPTION.0,
        WS_BORDER.0,
        WS_DLGFRAME.0,
        WS_THICKFRAME.0,
        WS_SYSMENU.0,
        WS_MINIMIZEBOX.0,
        WS_MAXIMIZEBOX.0,
    ] {
        assert_eq!(normalized & stripped, 0, "位 {stripped:#x} 应被剥离");
    }
    assert_ne!(normalized & WS_CLIPSIBLINGS.0, 0);
    assert_ne!(normalized & WS_VISIBLE.0, 0);
    assert_eq!(normalize_popup_style(normalized), normalized);

    // 普通带标题栏窗口样式也规范化为仅 POPUP + 白名单保留位。
    let overlapped = WS_CAPTION.0
        | WS_THICKFRAME.0
        | WS_SYSMENU.0
        | WS_MINIMIZEBOX.0
        | WS_MAXIMIZEBOX.0
        | WS_VISIBLE.0;
    assert_eq!(normalize_popup_style(overlapped), WS_POPUP.0 | WS_VISIBLE.0);
}

#[test]
fn normalize_popup_exstyle_clears_appwindow_and_sets_toolwindow() {
    let some_topmost = 0x0000_0008; // WS_EX_TOPMOST
    let input = WS_EX_APPWINDOW.0
        | WS_EX_WINDOWEDGE.0
        | WS_EX_CLIENTEDGE.0
        | WS_EX_DLGMODALFRAME.0
        | WS_EX_STATICEDGE.0
        | WS_EX_NOREDIRECTIONBITMAP.0
        | some_topmost;

    let normalized = normalize_popup_exstyle(input);
    assert_eq!(
        normalized & POPUP_STRIP_EXSTYLE_BITS,
        0,
        "任务栏与边框类扩展样式位应被剥离"
    );
    assert_eq!(normalized & WS_EX_APPWINDOW.0, 0);
    assert_eq!(
        normalized & WS_EX_NOREDIRECTIONBITMAP.0,
        WS_EX_NOREDIRECTIONBITMAP.0,
        "WS_EX_NOREDIRECTIONBITMAP 必须保留（WebView2 透明依赖）"
    );
    assert_eq!(normalized & WS_EX_TOOLWINDOW.0, WS_EX_TOOLWINDOW.0);
    assert_eq!(normalized & some_topmost, some_topmost);
    // 幂等。
    assert_eq!(normalize_popup_exstyle(normalized), normalized);
}

#[test]
fn peek_height_pixels_scales_with_dpi() {
    // PEEK_LOGICAL_HEIGHT = 15（与前端 --peek-h: 15px 一致）按 DPI 缩放取整。
    assert_eq!(PEEK_LOGICAL_HEIGHT, 15.0);
    assert_eq!(peek_height_pixels(1.0), 15);
    assert_eq!(peek_height_pixels(1.25), 19); // 18.75 → 19
    assert_eq!(peek_height_pixels(1.5), 23); // 22.5 → 23
    assert_eq!(peek_height_pixels(1.75), 26); // 26.25 → 26
    assert_eq!(peek_height_pixels(2.0), 30);
    // 非有限/非正缩放比例回退为 1.0（至少 1px）。
    assert_eq!(peek_height_pixels(0.0), 15);
    assert_eq!(peek_height_pixels(-2.0), 15);
    assert_eq!(peek_height_pixels(f64::NAN), 15);
}

#[test]
fn peek_geometry_aligns_left_edge_and_work_area_top() {
    let (position, size) = peek_window_geometry(320, 980, 0, 1.5);
    assert_eq!(position, PhysicalPosition::new(320, 0));
    assert_eq!(size, PhysicalSize::new(980, 23));

    // 副显示器：工作区顶部不在 0，宽度取主窗口物理宽度。
    let (position, size) = peek_window_geometry(-1920, 1225, 40, 1.25);
    assert_eq!(position, PhysicalPosition::new(-1920, 40));
    assert_eq!(size, PhysicalSize::new(1225, 19));
}

#[test]
fn saved_main_top_position_restores_top_after_collapse_slide() {
    // 收起动画结束：outer_position 在主顶部上方一个窗口高度 H → 还原保存 top = workArea.y。
    assert_eq!(saved_main_top_position(320, -760, 760, 0), (320, 0));
    // 旧/无动画路径：主窗口仍在顶部 → 保存当前 y。
    assert_eq!(saved_main_top_position(320, 0, 760, 0), (320, 0));
    // 被移动到非顶部位置 → 保留当前位置。
    assert_eq!(saved_main_top_position(320, 200, 760, 0), (320, 200));
    // 副显示器工作区起点非 0。
    assert_eq!(saved_main_top_position(-1920, -460, 500, 40), (-1920, 40));
}

#[test]
fn expanded_start_position_offsets_up_by_main_height() {
    assert_eq!(expanded_start_position(320, 0, 760), (320, -760));
    assert_eq!(expanded_start_position(-1920, 40, 500), (-1920, -460));
    // 极端负坐标饱和到 i32::MIN，不溢出。
    assert_eq!(expanded_start_position(10, i32::MIN, 10), (10, i32::MIN));
}

#[test]
fn main_position_needs_restore_only_within_slide_band() {
    let saved = (320, 0);
    assert!(main_position_needs_restore((320, -760), saved, 760));
    assert!(main_position_needs_restore((320, -100), saved, 760));
    // 已回到顶部 / x 不一致 / 超出滑动带 / 在顶部下方 → 不复位。
    assert!(!main_position_needs_restore((320, 0), saved, 760));
    assert!(!main_position_needs_restore((321, -100), saved, 760));
    assert!(!main_position_needs_restore((320, -761), saved, 760));
    assert!(!main_position_needs_restore((320, 10), saved, 760));
    assert!(!main_position_needs_restore((320, -1), saved, 0));
}

#[test]
fn peek_state_saves_reads_and_takes_main_position() {
    let state = PeekState::default();
    assert_eq!(state.saved_main_pos(), None);
    state.save_main_pos((12, 34));
    assert_eq!(state.saved_main_pos(), Some((12, 34)));
    assert_eq!(state.take_saved_main_pos(), Some((12, 34)));
    assert_eq!(state.saved_main_pos(), None);
}

#[test]
fn enter_peek_saves_main_position_before_hiding() {
    const SOURCE: &str = include_str!("../peek_window.rs");
    let production = SOURCE.split("#[cfg(test)]").next().unwrap_or(SOURCE);
    let start = production.find("pub fn enter_peek").unwrap();
    let end = production[start..]
        .find("pub fn expand_from_peek")
        .map(|offset| start + offset)
        .unwrap();
    let body = &production[start..end];
    assert!(body.contains("saved_main_top_position"));
    assert!(body.contains("state.save_main_pos("));
    let save = body
        .find("state.save_main_pos(")
        .expect("enter_peek 应保存主窗口顶部位置");
    let log = body
        .find("peek_enter_saved_pos")
        .expect("enter_peek 应记录 peek_enter_saved_pos");
    let hide = body.find("main.hide()").unwrap();
    assert!(save < hide, "保存位置必须先于 main.hide()");
    assert!(log < hide, "diag 记录必须先于 main.hide()");
}

#[test]
fn tray_paths_restore_main_position_and_reset_peek_state() {
    const TRAY: &str = include_str!("../tray.rs");
    let production = TRAY.split("#[cfg(test)]").next().unwrap_or(TRAY);
    let start = production
        .find("pub fn restore_main_position_if_needed")
        .expect("tray 应实现 restore_main_position_if_needed");
    let end = production[start..]
        .find("\n}\n")
        .map(|offset| start + offset)
        .unwrap();
    let body = &production[start..end];
    for needle in [
        "take_saved_main_pos",
        "main_position_needs_restore",
        "main.set_position(",
        "PeekPhase::Normal",
    ] {
        assert!(body.contains(needle), "restore_main_position_if_needed 应包含 {needle}");
    }
    for func in [
        "pub fn hide_peek_for_close",
        "pub fn show_main_window",
        "pub fn quit_app",
    ] {
        let fstart = production.find(func).expect("tray 应存在对应函数");
        let fend = production[fstart..]
            .find("\n}\n")
            .map(|offset| fstart + offset)
            .unwrap();
        let fbody = &production[fstart..fend];
        assert!(
            fbody.contains("restore_main_position_if_needed(app)"),
            "{func} 应调用 restore_main_position_if_needed 复位位置与 PeekState"
        );
    }
}
