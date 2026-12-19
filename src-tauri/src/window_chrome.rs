//! Windows 11 窗口外观（最稳组合：caption 样式 + tao undecorated + DWM 系统 backdrop）：
//! - 窗口框架：`decorations: false`（tao 原生 undecorated，保留 caption 类样式，由 tao 的
//!   `WM_NCCALCSIZE` 把非客户区归零来隐藏系统标题栏；不强制 `WS_POPUP`、不拦截 NC 消息）；
//! - 亚克力：空区域 `DwmEnableBlurBehindWindow` + `DWMWA_SYSTEMBACKDROP_TYPE =
//!   DWMSBT_TRANSIENTWINDOW`（blur-behind 透明窗口，不使用 sheet-of-glass extend frame）；
//! - 保留 DWM 8px 系统圆角（与前端 `--app-radius` 一致）、边框色 NONE、边框厚度 0、暗色模式；
//! - 代价：接受 DWM 外阴影（不再尝试去阴影）。

/// 保持亚克力 backdrop 的子类 id（唯一值，避开 wry 的 `WM_USER + 0x64/0x66` 与
/// tauri-runtime-wry 的 `WM_USER + 1`）。
const BACKDROP_SUBCLASS_ID: usize = 0x5446_5441;

/// 是否需要子类接管：仅 `WM_NCACTIVATE` 失活（wParam=FALSE）时保持亚克力。
///
/// `WM_NCCALCSIZE`/`WM_NCPAINT`/激活时的 `WM_NCACTIVATE` 一律不接管，交还 tao 的
/// undecorated 原生处理。
fn should_keep_backdrop_active(msg: u32, wparam: usize) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::WM_NCACTIVATE;
    msg == WM_NCACTIVATE && wparam == 0
}

/// 主窗口子类过程（comctl32 `SetWindowSubclass` 链）。
///
/// Win11 22H2+ 的 `DWMSBT_TRANSIENTWINDOW` 系统 backdrop 在窗口失焦（NC 失活）时会被 DWM
/// 换成实心回退色，重贴 `DwmSetWindowAttribute` 无效。这里只在失活时接管 `WM_NCACTIVATE`：
/// 不链给原过程，改为 `DefWindowProcW(hwnd, msg, TRUE, -1)` 让 DWM 按 active 绘制亚克力，
/// 并返回 TRUE 表示已处理（避免系统回退绘制默认 NC）；激活时放行给 tao 的 undecorated
/// 原生处理。焦点事件走独立的 `WM_SETFOCUS/WM_KILLFOCUS`，不受影响。
/// `WM_NCCALCSIZE`/`WM_NCPAINT` 不做任何拦截，标题栏/边框隐藏完全依赖 tao 的
/// undecorated 逻辑。其余消息经 `DefSubclassProc` 沿子类链继续传递
/// （wry/tauri 的子类 → 原 GWLP_WNDPROC）。
unsafe extern "system" fn keep_backdrop_active_proc(
    hwnd: windows::Win32::Foundation::HWND,
    msg: u32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
    _id: usize,
    _data: usize,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::{DefWindowProcW, WM_NCDESTROY};

    if should_keep_backdrop_active(msg, wparam.0) {
        // 失活时按 active 重绘：DWM 不换成实心回退色，亚克力保持模糊。
        let _ = DefWindowProcW(hwnd, msg, WPARAM(1), LPARAM(-1));
        return LRESULT(1);
    }
    if msg == WM_NCDESTROY {
        let _ = RemoveWindowSubclass(hwnd, Some(keep_backdrop_active_proc), BACKDROP_SUBCLASS_ID);
    }
    DefSubclassProc(hwnd, msg, wparam, lparam)
}

/// 安装失活亚克力保持的子类（不改写窗口样式）：
/// - 标题栏/边框隐藏交还 tao 的 undecorated 逻辑（`decorations: false`），不再自行拦截
///   `WM_NCCALCSIZE/WM_NCPAINT`；
/// - 安装 `keep_backdrop_active_proc` 子类，仅在 `WM_NCACTIVATE` 失活时保持亚克力，
///   激活时放行。
///
/// DWM 属性、透明与亚克力不在这里应用：setup 中后续还有 `hide_from_alt_tab` 与
/// `snap_guard::install` 的样式重写 + `SWP_FRAMECHANGED`，提前应用的 DWM 状态会失效
/// （亚克力消失、窗口外缘重新出现 1px 边框线）。最终状态统一由
/// `finalize_window_chrome` 在样式稳定后应用。
pub fn apply_window_chrome(hwnd: windows::Win32::Foundation::HWND) {
    use windows::Win32::UI::Shell::SetWindowSubclass;

    unsafe {
        let _ = SetWindowSubclass(
            hwnd,
            Some(keep_backdrop_active_proc),
            BACKDROP_SUBCLASS_ID,
            0,
        );
    }
}

/// DWM 非客户区渲染策略：保持默认的 `DWMNCRP_USEWINDOWSTYLE`。
///
/// 不再使用 `DWMNCRP_DISABLED`——那会让 DWM 跳过 NC 渲染，旧式（XP）外框回来且自绘 resize
/// 命中失效。本组合接受 DWM 外阴影（不再尝试去阴影，也不强制 `WS_POPUP`）。
///
/// 纯函数便于单测断言所选策略常量。
fn nc_rendering_policy() -> windows::Win32::Graphics::Dwm::DWMNCRENDERINGPOLICY {
    use windows::Win32::Graphics::Dwm::DWMNCRP_USEWINDOWSTYLE;
    DWMNCRP_USEWINDOWSTYLE
}

/// 应用 DWM 窗口属性：
/// - `DWMWA_NCRENDERING_POLICY = DWMNCRP_USEWINDOWSTYLE`：显式恢复默认策略（覆盖历史可能
///   残留的 `DWMNCRP_DISABLED`，否则 DWM 不渲染 NC、旧式外框回来且 resize 失效）；
/// - `DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND`（DWM 系统圆角，Win11 为 8px，
///   与前端 `--app-radius: 8px` 一致）；`SetWindowRgn` 只能裁剪窗口表面与命中测试，
///   无法裁剪 DWM 亚克力 backdrop 层，自绘 region 圆角藏不住直角边，故用系统圆角；
/// - `DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE` 且 `DWMWA_VISIBLE_FRAME_BORDER_THICKNESS = 0`
///   （Win11 22H2+）：去掉窗口外缘 1px 亮线（贴顶 20px 指示条上最明显的那条横线）；
///   不设置 `DWMWA_CAPTION_COLOR`；
/// - `DWMWA_USE_IMMERSIVE_DARK_MODE = 1`：避免系统浅色主题下 active 亚克力 tint 偏亮。
///
/// `SetWindowLongPtr(GWL_STYLE)` + `SetWindowPos(SWP_FRAMECHANGED)` 会让 DWM 重建窗口框架并
/// 丢弃这些属性，因此只能在最终样式确定后调用（见 `finalize_window_chrome` 与
/// `snap_guard` 每次样式纠正后的 `reapply_backdrop`）。旧版 Windows 不支持这些属性或调用
/// 失败时直接忽略，不 panic。
fn apply_dwm_attributes(hwnd: windows::Win32::Foundation::HWND) {
    use std::ffi::c_void;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_NCRENDERING_POLICY,
        DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_VISIBLE_FRAME_BORDER_THICKNESS,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DWM_WINDOW_CORNER_PREFERENCE,
    };

    let nc_policy = nc_rendering_policy();
    let corner_preference: DWM_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND;
    let border_color: u32 = DWMWA_COLOR_NONE;
    // Win11 22H2+ 的可见边框厚度；旧系统不支持该属性，调用失败直接忽略。
    let border_thickness: u32 = 0;
    // DWM 期望 BOOL（Win32 BOOL = 4 字节整型，TRUE = 1）。
    let dark_mode: i32 = 1;
    unsafe {
        // 先恢复默认 NC 渲染策略（USEWINDOWSTYLE，非 DISABLED），再应用圆角/边框厚度/暗色。
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_NCRENDERING_POLICY,
            &nc_policy as *const _ as *const c_void,
            std::mem::size_of_val(&nc_policy) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner_preference as *const _ as *const c_void,
            std::mem::size_of_val(&corner_preference) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &border_color as *const _ as *const c_void,
            std::mem::size_of_val(&border_color) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_VISIBLE_FRAME_BORDER_THICKNESS,
            &border_thickness as *const _ as *const c_void,
            std::mem::size_of_val(&border_thickness) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark_mode as *const _ as *const c_void,
            std::mem::size_of_val(&dark_mode) as u32,
        );
    }
}

/// 恢复窗口透明与亚克力（DWM 系统 backdrop，不使用 sheet-of-glass extend frame）：
/// 1) 空区域 `DwmEnableBlurBehindWindow`（tao 在创建 transparent 窗口时即如此，客户区完全透明）；
/// 2) `DWMWA_SYSTEMBACKDROP_TYPE = DWMSBT_TRANSIENTWINDOW`（Tauri windowEffects acrylic /
///    window-vibrancy 0.8 在 Win11 22H2+ 应用 acrylic 的同一路径）；旧系统不支持时忽略失败，
///    保留创建时的 accent 策略。
///
/// 必须 blur-behind 在前、亚克力在后：反序会让 blur-behind 覆盖掉亚克力的 backdrop。
fn restore_backdrop(hwnd: windows::Win32::Foundation::HWND) {
    use std::ffi::c_void;
    use windows::Win32::Graphics::Dwm::{
        DwmEnableBlurBehindWindow, DwmSetWindowAttribute, DWMSBT_TRANSIENTWINDOW,
        DWMWA_SYSTEMBACKDROP_TYPE, DWM_BB_BLURREGION, DWM_BB_ENABLE, DWM_BLURBEHIND,
        DWM_SYSTEMBACKDROP_TYPE,
    };
    use windows::Win32::Graphics::Gdi::{CreateRectRgn, DeleteObject};

    unsafe {
        // 与 tao 的透明窗口实现一致：空区域（right/bottom = -1）表示整个窗口透明。
        let region = CreateRectRgn(0, 0, -1, -1);
        let blur = DWM_BLURBEHIND {
            dwFlags: DWM_BB_ENABLE | DWM_BB_BLURREGION,
            fEnable: true.into(),
            hRgnBlur: region,
            fTransitionOnMaximized: false.into(),
        };
        let _ = DwmEnableBlurBehindWindow(hwnd, &blur);
        let _ = DeleteObject(region.into());

        let backdrop: DWM_SYSTEMBACKDROP_TYPE = DWMSBT_TRANSIENTWINDOW;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_SYSTEMBACKDROP_TYPE,
            &backdrop as *const _ as *const c_void,
            std::mem::size_of_val(&backdrop) as u32,
        );
    }
}

/// 样式被外部重写并纠正后重新应用 DWM 属性与透明/亚克力（不改样式，不会触发递归）。
/// 顺序：DWM 属性（NC 策略为默认 `USEWINDOWSTYLE` + 圆角/边框厚度/暗色）→
/// blur-behind(空区域) → `DWMWA_SYSTEMBACKDROP_TYPE = DWMSBT_TRANSIENTWINDOW`，
/// 保证亚克力最后附着。
pub(crate) fn reapply_backdrop(hwnd: windows::Win32::Foundation::HWND) {
    apply_dwm_attributes(hwnd);
    restore_backdrop(hwnd);
}

/// 在所有样式纠正（`hide_from_alt_tab`、`snap_guard::install`）之后调用：
/// - 重新应用 DWM 属性、透明与亚克力（此前的 `SWP_FRAMECHANGED` 会重置它们）；
/// - 通过窗口消息链（子类 → snap_guard → tao）补发一次 `WM_NCACTIVATE(TRUE)`，使亚克力在
///   失焦时保持模糊而非变实心；不直接调用 `DefWindowProcW` 绕过 tao，激活态仍由 tao 的
///   undecorated 处理与默认过程决定。
///
/// 不在此处补任务栏按钮：启动阶段过早调用 `AddTab` 会被 shell 异步重评估（`WS_EX_TOOLWINDOW`）
/// 移除；补按钮统一延后到 `snap_guard` 的延迟重放与 ~100ms 重试（及 `TaskbarCreated`）。
pub fn finalize_window_chrome(hwnd: windows::Win32::Foundation::HWND) {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{SendMessageW, WM_NCACTIVATE};

    reapply_backdrop(hwnd);
    unsafe {
        // 启动时若窗口尚未激活，补一次 NC 激活，避免首帧即落入失焦实心回退色。
        // SendMessageW 经过本模块子类（激活态放行）与 tao 的窗口过程，不绕过 undecorated 逻辑。
        let _ = SendMessageW(hwnd, WM_NCACTIVATE, Some(WPARAM(1)), Some(LPARAM(-1)));
    }
}

/// 让窗口不再出现在 Alt+Tab / Win+Tab 切换器中（任务栏按钮由 `ensure_taskbar_tab` 在最终
/// 样式确定后补回）。
///
/// Alt+Tab 与任务管理器的「应用」枚举都按扩展样式过滤窗口。tao 在窗口需要任务栏按钮时
/// 默认设置 `WS_EX_APPWINDOW`，而它与 `WS_EX_TOOLWINDOW` 并存时 APPWINDOW 优先，
/// 窗口仍会出现在切换器和任务管理器里；因此这里先清掉 `WS_EX_APPWINDOW` 再设置
/// `WS_EX_TOOLWINDOW`，并用 `SetWindowPos(SWP_FRAMECHANGED)` 让其立即生效。
/// 注意不能在本函数里补任务栏按钮：后续 `snap_guard` 的样式纠正还会触发
/// `SWP_FRAMECHANGED`，shell 会按 TOOLWINDOW 重新评估并移除按钮。
pub fn hide_from_alt_tab(hwnd: windows::Win32::Foundation::HWND) {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
    };

    unsafe {
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let new_ex_style = (ex_style & !(WS_EX_APPWINDOW.0 as isize)) | WS_EX_TOOLWINDOW.0 as isize;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex_style);
        // 不移动、不缩放、不改层级、不激活，只让新样式立即生效。
        let swp = SetWindowPos(
            hwnd,
            None,
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        );
        crate::diag::log(
            "hide_from_alt_tab",
            &format!(
                "hwnd=0x{:X} ex=0x{:08X}->0x{:08X} swp={}",
                hwnd.0 as usize,
                ex_style as u32,
                new_ex_style as u32,
                if swp.is_ok() { "ok" } else { "err" }
            ),
        );
    }
}

/// 通过 `ITaskbarList::AddTab` 给带 `WS_EX_TOOLWINDOW` 的窗口补上任务栏按钮。
///
/// 只应在 `snap_guard` 的延迟重放（tao 的 `SWP_FRAMECHANGED` 完成后）、~100ms 重试定时器
/// 与 `TaskbarCreated`（Explorer 重启）时调用；过早调用会被 shell 的样式重评估移除。
/// HrInit/AddTab 失败时输出诊断（成功不刷屏）。
pub(crate) fn ensure_taskbar_tab(hwnd: windows::Win32::Foundation::HWND) {
    use windows::core::IUnknown;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{ITaskbarList, TaskbarList};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, IsWindowVisible, GWL_EXSTYLE,
    };

    let hwnd_val = hwnd.0 as usize;
    // 隐藏窗口上 AddTab 会被 shell 忽略/缓存旧状态（如 main.hide() 触发的重放）：
    // 不可见时跳过，等 WM_SHOWWINDOW 或显示后重试再补。
    if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
        crate::diag::log("taskbar_skip_hidden", &format!("hwnd=0x{hwnd_val:X}"));
        return;
    }
    let ex_style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32 };
    unsafe {
        // 主线程可能已初始化 COM：S_FALSE（重复初始化）与 RPC_E_CHANGED_MODE（已是 MTA）
        // 都不影响随后的 CoCreateInstance；返回值写入日志便于诊断。
        let coinit = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        crate::diag::log(
            "taskbar_begin",
            &format!(
                "hwnd=0x{hwnd_val:X} visible=1 exstyle=0x{ex_style:08X} coinit=0x{:08X}",
                coinit.0
            ),
        );
        match CoCreateInstance::<_, ITaskbarList>(&TaskbarList, None::<&IUnknown>, CLSCTX_SERVER) {
            Ok(taskbar) => {
                if let Err(err) = taskbar.HrInit() {
                    crate::diag::log(
                        "taskbar_hrinit_fail",
                        &format!("hwnd=0x{hwnd_val:X} err={err:?}"),
                    );
                    eprintln!("[window_chrome] ITaskbarList::HrInit failed: {err:?}");
                    // HrInit 失败时 AddTab 无效，直接返回。
                    return;
                }
                match taskbar.AddTab(hwnd) {
                    Ok(()) => {
                        crate::diag::log("taskbar_addtab_ok", &format!("hwnd=0x{hwnd_val:X}"))
                    }
                    Err(err) => {
                        crate::diag::log(
                            "taskbar_addtab_fail",
                            &format!("hwnd=0x{hwnd_val:X} err={err:?}"),
                        );
                        eprintln!("[window_chrome] ITaskbarList::AddTab failed: {err:?}");
                    }
                }
            }
            Err(err) => {
                crate::diag::log(
                    "taskbar_cocreate_fail",
                    &format!("hwnd=0x{hwnd_val:X} err={err:?}"),
                );
                eprintln!("[window_chrome] CoCreateInstance(ITaskbarList) failed: {err:?}");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nc_rendering_policy_stays_default_not_disabled() {
        use windows::Win32::Graphics::Dwm::{DWMNCRP_DISABLED, DWMNCRP_USEWINDOWSTYLE};

        // DWMNCRP_DISABLED 会让 DWM 跳过 NC 渲染（旧式外框回来 + resize 失效）；
        // 本组合接受 DWM 外阴影，这里只保持默认策略。
        assert_eq!(nc_rendering_policy(), DWMNCRP_USEWINDOWSTYLE);
        assert_ne!(nc_rendering_policy(), DWMNCRP_DISABLED);
    }

    #[test]
    fn ensure_taskbar_tab_checks_visibility_and_stops_on_hrinit_failure() {
        const SOURCE: &str = include_str!("window_chrome.rs");
        let start = SOURCE.find("pub(crate) fn ensure_taskbar_tab").unwrap();
        let end = SOURCE[start..]
            .find("\n#[cfg(test)]")
            .map(|offset| start + offset)
            .unwrap_or(SOURCE.len());
        let body = &SOURCE[start..end];
        let visible_check = body.find("IsWindowVisible").expect("应先检查窗口可见性");
        let add_tab = body.find("taskbar.AddTab(hwnd)").expect("应调用 AddTab");
        assert!(
            visible_check < add_tab,
            "IsWindowVisible 检查必须在 AddTab 之前"
        );
        assert!(
            body.contains("taskbar_skip_hidden"),
            "隐藏窗口跳过 AddTab 应写诊断日志"
        );
        let hrinit = body.find("taskbar.HrInit()").expect("应调用 HrInit");
        let hrinit_fail = body.find("taskbar_hrinit_fail").unwrap();
        assert!(
            hrinit < hrinit_fail && hrinit_fail < add_tab,
            "HrInit 失败应记录并提前返回，不继续 AddTab"
        );
        let return_at = body[hrinit_fail..].find("return;").unwrap() + hrinit_fail;
        assert!(return_at < add_tab, "HrInit 失败应提前返回，不继续 AddTab");
    }

    #[test]
    fn only_deactivated_ncactivate_is_handled_locally() {
        use windows::Win32::UI::WindowsAndMessaging::{
            WM_ACTIVATE, WM_NCACTIVATE, WM_NCCALCSIZE, WM_NCPAINT, WM_SIZE,
        };

        // 仅失活（wParam=FALSE）时接管以保持亚克力；激活放行给 tao。
        assert!(should_keep_backdrop_active(WM_NCACTIVATE, 0));
        assert!(!should_keep_backdrop_active(WM_NCACTIVATE, 1));

        // 原生非客户区计算/绘制交还 tao 的 undecorated 逻辑。
        assert!(!should_keep_backdrop_active(WM_NCCALCSIZE, 1));
        assert!(!should_keep_backdrop_active(WM_NCPAINT, 0));

        // 其它消息沿子类链继续传递。
        assert!(!should_keep_backdrop_active(WM_ACTIVATE, 0));
        assert!(!should_keep_backdrop_active(WM_SIZE, 0));
    }
}
