//! 取消本窗口的 Windows 贴靠/最大化行为（仅本窗口，不改系统设置）。
//!
//! 从 `GWL_STYLE` 只剥离 `WS_SIZEBOX | WS_MAXIMIZEBOX`（保留 caption 样式位，不强制
//! `WS_POPUP`），在样式变化消息中持续纠正并重放 DWM 属性/任务栏按钮；子类化主窗口
//! WndProc 接管 `WM_NCLBUTTONDOWN(HTCAPTION)` 自绘拖动、吞掉双击最大化/`SC_MAXIMIZE`，
//! 并通过 `WM_NCHITTEST` + `subclass_overlay` 自绘 resize 循环（避免系统 sizing loop 贴靠）。

mod drag;
mod hit_test;
mod resize;
#[cfg(test)]
mod tests;

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::OnceLock;

use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::*;

use self::drag::run_drag_loop;
use self::hit_test::{
    get_x_lparam, get_y_lparam, is_resize_hit, resize_frame_metrics, resize_hit_at,
    resize_hit_at_cursor, resize_hit_in_rect, set_resize_cursor,
};
use self::resize::run_resize_loop;

/// 剥离的窗口样式位：仅 `WS_SIZEBOX`（= `WS_THICKFRAME`）与 `WS_MAXIMIZEBOX`。
/// 保留 `WS_CAPTION` 等 caption 类样式位（tao `decorations: false` 的 undecorated 逻辑据此
/// 通过 `WM_NCCALCSIZE` 隐藏系统标题栏）；不强制 `WS_POPUP`，接受 DWM 外阴影。
const STRIP_STYLE_BITS: u32 = WS_SIZEBOX.0 | WS_MAXIMIZEBOX.0;

/// 规范化 `GWL_STYLE`：只剥离 `WS_SIZEBOX | WS_MAXIMIZEBOX`，caption 类样式位与其余位
/// （`WS_CAPTION`、`WS_VISIBLE`、`WS_CLIPSIBLINGS` 等）原样保留。幂等：已规范化时返回原值。
fn normalize_window_style(style: u32) -> u32 {
    style & !STRIP_STYLE_BITS
}

/// 规范化 `GWL_EXSTYLE`：清除 `WS_EX_APPWINDOW`（避免出现在 Alt+Tab/任务管理器），
/// 置 `WS_EX_TOOLWINDOW`（任务栏按钮由 `ITaskbarList::AddTab` 补回），其余位
/// （`WS_EX_TOPMOST`、`WS_EX_LAYERED` 等）原样保留。幂等。
fn normalize_window_exstyle(ex_style: u32) -> u32 {
    (ex_style & !WS_EX_APPWINDOW.0) | WS_EX_TOOLWINDOW.0
}

/// 任务栏按钮补加的重试定时器（一次性；100ms 后触发，覆盖 shell 异步移除按钮的时序）。
const TASKBAR_RETRY_TIMER_ID: usize = 0x5446;
const TASKBAR_RETRY_DELAY_MS: u32 = 100;
static ORIGINAL_WNDPROC: OnceLock<WNDPROC> = OnceLock::new();
/// 已接管的 Tauri overlay 子窗口 HWND（0 = 未接管）及其原 WndProc。
static OVERLAY_SUBCLASSED_HWND: AtomicIsize = AtomicIsize::new(0);
static ORIGINAL_OVERLAY_WNDPROC: AtomicIsize = AtomicIsize::new(0);
static IN_DRAG_LOOP: AtomicBool = AtomicBool::new(false);
static IN_RESIZE_LOOP: AtomicBool = AtomicBool::new(false);
static STRIPPING_STYLE: AtomicBool = AtomicBool::new(false);
static STRIPPING_EXSTYLE: AtomicBool = AtomicBool::new(false);
/// 重放 DWM/Shell 状态的重入保护（避免 reapply 自身同步触发的 `WM_STYLECHANGED` 递归）。
static REPLAYING_BACKDROP: AtomicBool = AtomicBool::new(false);
/// 是否已有一条延迟重放消息在队列中（避免连续样式变化堆积消息）。
static REPLAY_PENDING: AtomicBool = AtomicBool::new(false);
/// 延迟重放用的私有窗口消息（`RegisterWindowMessageW` 保证不与系统/tao/wry 消息冲突）。
static REAPPLY_MSG: OnceLock<u32> = OnceLock::new();
/// 任务栏重建广播消息（Explorer 重启时广播的 `TaskbarCreated`）。
static TASKBAR_CREATED_MSG: OnceLock<u32> = OnceLock::new();

/// 取 `TaskbarCreated` 消息 id（首次调用时注册；失败返回 0，调用方需判非 0）。
fn taskbar_created_message() -> u32 {
    *TASKBAR_CREATED_MSG.get_or_init(|| unsafe { RegisterWindowMessageW(w!("TaskbarCreated")) })
}
/// 取延迟重放消息 id（首次调用时注册）。
fn reapply_message() -> u32 {
    *REAPPLY_MSG.get_or_init(|| unsafe {
        let id = RegisterWindowMessageW(w!("TFT_OVERLAY_REAPPLY_BACKDROP_STATE"));
        if id == 0 {
            // 注册失败时退回 WM_APP 私有区间。
            0x8000 + 0x54
        } else {
            id
        }
    })
}

/// `WM_STYLECHANGED` 通知的是 `GWL_STYLE`/`GWL_EXSTYLE` 就重放（不依赖 needs_fix：
/// `STYLECHANGING` 已规范化，tao 随后的 `SWP_FRAMECHANGED` 仍会重置 DWM 属性）。
fn style_changed_needs_replay(which: i32, lparam: isize) -> bool {
    lparam != 0 && (which == GWL_STYLE.0 || which == GWL_EXSTYLE.0)
}

/// 立即重放 DWM 属性/透明亚克力（带重入保护；不改样式，不触发样式递归）。
/// 不在此处 `AddTab`：此刻早于 tao 的 `SWP_FRAMECHANGED`，按钮会被 shell 随后移除。
fn replay_backdrop_state(hwnd: HWND) {
    if REPLAYING_BACKDROP.swap(true, Ordering::SeqCst) {
        return;
    }
    crate::window_chrome::reapply_backdrop(hwnd);
    REPLAYING_BACKDROP.store(false, Ordering::SeqCst);
}

/// 约 100ms 后补一次 `AddTab`（一次性定时器；重复调用只重置同一 id，不会堆积）。
fn schedule_taskbar_tab(hwnd: HWND) {
    let timer = unsafe {
        SetTimer(
            Some(hwnd),
            TASKBAR_RETRY_TIMER_ID,
            TASKBAR_RETRY_DELAY_MS,
            None,
        )
    };
    crate::diag::log(
        "taskbar_timer_schedule",
        &format!("hwnd=0x{:X} timer={timer}", hwnd.0 as usize),
    );
}

/// 样式变化后：先立即重放一次，再投递一条私有消息做延迟重放（tao 的
/// `SetWindowPos(SWP_FRAMECHANGED)` 在 `WM_STYLECHANGED` 返回后才执行并重置 DWM 属性）。
fn schedule_backdrop_replay(hwnd: HWND) {
    crate::diag::log("replay_immediate", &format!("hwnd=0x{:X}", hwnd.0 as usize));
    replay_backdrop_state(hwnd);
    if REPLAY_PENDING.swap(true, Ordering::SeqCst) {
        return;
    }
    let msg = reapply_message();
    unsafe {
        if PostMessageW(Some(hwnd), msg, WPARAM(0), LPARAM(0)).is_err() {
            REPLAY_PENDING.store(false, Ordering::SeqCst);
            crate::diag::log("replay_post_fail", &format!("hwnd=0x{:X}", hwnd.0 as usize));
        }
    }
}

/// 安装本窗口级贴靠禁用逻辑；任何一步失败都安静跳过，不 panic。
pub fn install(hwnd: HWND) {
    unsafe {
        // 1) 先子类化主窗口（含 Tauri 的 SetWindowSubclass 链 → tao 原始 WndProc）
        if ORIGINAL_WNDPROC.get().is_none() {
            let old = GetWindowLongPtrW(hwnd, GWLP_WNDPROC);
            if old != 0 {
                let old_proc: WNDPROC = std::mem::transmute::<isize, WNDPROC>(old);
                if ORIGINAL_WNDPROC.set(old_proc).is_ok() {
                    let proc: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT =
                        parent_subclass_proc;
                    let _ = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, proc as usize as isize);
                }
            }
        }

        // 2) 规范化样式与扩展样式（只剥 WS_SIZEBOX | WS_MAXIMIZEBOX；保证
        //    TOOLWINDOW/无 APPWINDOW）并让非客户区重新计算
        strip_style_bits(hwnd);
        strip_exstyle_bits(hwnd);
        let _ = SetWindowPos(
            hwnd,
            None,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
        // 立即重放 DWM 状态并投递延迟重放：tao 的 SWP_FRAMECHANGED 完成后才补任务栏按钮
        // （延迟重放 + ~100ms 重试），避免早于 shell 样式重评被移除。
        schedule_backdrop_replay(hwnd);

        // 3) 子类化 Tauri 的无边框 resize 命中子窗口（顶部条带）；此刻尚未创建时，
        //    之后主窗口每次 WM_NCHITTEST 都会静默重试（见 subclass_overlay）。
        subclass_overlay(hwnd);
    }
}

/// 查找并接管 Tauri 的无边框 resize 命中子窗口（类 `TAURI_DRAG_RESIZE_BORDERS`，WS_CHILD）。
///
/// - 该子窗口自带的 WndProc 在 `WM_NCHITTEST`/`WM_NCLBUTTONDOWN` 里先检查父窗口
///   `WS_SIZEBOX`（`undecorated_resizing.rs:290-293`、`343-346`），本模块剥离该样式位后
///   它会直接 `DefWindowProcW`，等于放弃命中，所以必须换成自己的子类过程；
/// - 可重复调用：已接管的 HWND 仍有效则直接返回（不比较 GWLP_WNDPROC，因为 user32 返回的是
///   内部 thunk 地址而非传入的函数地址）；若子窗口被 Tauri 重建（旧 HWND 失效、新 HWND、
///   原类过程），会重新接管。
unsafe fn subclass_overlay(hwnd: HWND) {
    let known = OVERLAY_SUBCLASSED_HWND.load(Ordering::SeqCst);
    if known != 0 && IsWindow(Some(HWND(known as *mut std::ffi::c_void))).as_bool() {
        return;
    }
    let Ok(overlay) = FindWindowExW(
        Some(hwnd),
        None,
        w!("TAURI_DRAG_RESIZE_BORDERS"),
        w!("TAURI_DRAG_RESIZE_WINDOW"),
    ) else {
        return;
    };
    let current = GetWindowLongPtrW(overlay, GWLP_WNDPROC);
    if current == 0 {
        return;
    }
    let ours: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT =
        overlay_subclass_proc;
    if SetWindowLongPtrW(overlay, GWLP_WNDPROC, ours as usize as isize) != 0 {
        ORIGINAL_OVERLAY_WNDPROC.store(current, Ordering::SeqCst);
        OVERLAY_SUBCLASSED_HWND.store(overlay.0 as isize, Ordering::SeqCst);
    }
}

/// 将 `GWL_STYLE` 规范化：只剥离 `WS_SIZEBOX | WS_MAXIMIZEBOX`（不改写其它位）；
/// 带重入保护（修改样式会同步触发 `WM_STYLECHANGED`）。
unsafe fn strip_style_bits(hwnd: HWND) {
    if STRIPPING_STYLE.swap(true, Ordering::SeqCst) {
        return;
    }
    let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
    let normalized = normalize_window_style(style);
    if normalized != style {
        let _ = SetWindowLongPtrW(hwnd, GWL_STYLE, normalized as isize);
    }
    STRIPPING_STYLE.store(false, Ordering::SeqCst);
}

/// 将 `GWL_EXSTYLE` 规范化：清除 `WS_EX_APPWINDOW`、置 `WS_EX_TOOLWINDOW`，保留其它位
/// （带重入保护；修改扩展样式会同步触发 `WM_STYLECHANGED`）。
unsafe fn strip_exstyle_bits(hwnd: HWND) {
    if STRIPPING_EXSTYLE.swap(true, Ordering::SeqCst) {
        return;
    }
    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
    let normalized = normalize_window_exstyle(ex_style);
    if normalized != ex_style {
        let _ = SetWindowLongPtrW(hwnd, GWL_EXSTYLE, normalized as isize);
    }
    STRIPPING_EXSTYLE.store(false, Ordering::SeqCst);
}

unsafe fn call_original(
    orig: Option<WNDPROC>,
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match orig {
        Some(proc_) => CallWindowProcW(proc_, hwnd, msg, wparam, lparam),
        None => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe extern "system" fn parent_subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let orig = ORIGINAL_WNDPROC.get().copied();
    if msg == reapply_message() {
        // 之前投递的延迟重放：tao 的 SetWindowPos(SWP_FRAMECHANGED) 已完成，重新应用全套状态。
        REPLAY_PENDING.store(false, Ordering::SeqCst);
        crate::diag::log("replay_delayed", &format!("hwnd=0x{:X}", hwnd.0 as usize));
        replay_backdrop_state(hwnd);
        // 此时才补任务栏按钮，并再延迟重试一次，覆盖 shell 异步移除按钮的时序。
        crate::window_chrome::ensure_taskbar_tab(hwnd);
        schedule_taskbar_tab(hwnd);
        return LRESULT(0);
    }
    let taskbar_created = taskbar_created_message();
    if taskbar_created != 0 && msg == taskbar_created {
        // Explorer 重启/任务栏重建：重新保证 TOOLWINDOW/无 APPWINDOW 并补回按钮。
        crate::diag::log("taskbar_created", &format!("hwnd=0x{:X}", hwnd.0 as usize));
        strip_exstyle_bits(hwnd);
        let _ = SetWindowPos(
            hwnd,
            None,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
        crate::window_chrome::ensure_taskbar_tab(hwnd);
        schedule_taskbar_tab(hwnd);
        return LRESULT(0);
    }
    match msg {
        WM_SHOWWINDOW => {
            let show = wparam.0 != 0;
            crate::diag::log(
                "wm_showwindow",
                &format!(
                    "hwnd=0x{:X} show={show} is_visible={}",
                    hwnd.0 as usize,
                    IsWindowVisible(hwnd).as_bool()
                ),
            );
            if show {
                // 窗口重新显示后延迟补任务栏按钮（覆盖 shell 异步样式评估）。
                schedule_taskbar_tab(hwnd);
            }
        }
        WM_TIMER => {
            if wparam.0 == TASKBAR_RETRY_TIMER_ID {
                let _ = KillTimer(Some(hwnd), TASKBAR_RETRY_TIMER_ID);
                crate::diag::log(
                    "taskbar_timer_fire",
                    &format!("hwnd=0x{:X}", hwnd.0 as usize),
                );
                crate::window_chrome::ensure_taskbar_tab(hwnd);
                return LRESULT(0);
            }
        }
        WM_NCLBUTTONDOWN => {
            let hit = wparam.0 as u32;
            if hit == HTCAPTION {
                if !IN_DRAG_LOOP.swap(true, Ordering::SeqCst) {
                    run_drag_loop(hwnd);
                    IN_DRAG_LOOP.store(false, Ordering::SeqCst);
                }
                return LRESULT(0);
            }
            if is_resize_hit(hit) {
                if !IN_RESIZE_LOOP.swap(true, Ordering::SeqCst) {
                    run_resize_loop(hwnd, hit);
                    IN_RESIZE_LOOP.store(false, Ordering::SeqCst);
                }
                return LRESULT(0);
            }
        }
        WM_NCLBUTTONDBLCLK => {
            if wparam.0 as u32 == HTCAPTION {
                return LRESULT(0);
            }
        }
        WM_SYSCOMMAND => {
            if (wparam.0 as u32 & 0xFFF0) == SC_MAXIMIZE {
                return LRESULT(0);
            }
        }
        WM_STYLECHANGING => {
            if lparam.0 != 0 {
                let styles = &mut *(lparam.0 as *mut STYLESTRUCT);
                let which = wparam.0 as i32;
                let before = styles.styleNew;
                if which == GWL_STYLE.0 {
                    styles.styleNew = normalize_window_style(styles.styleNew);
                } else if which == GWL_EXSTYLE.0 {
                    styles.styleNew = normalize_window_exstyle(styles.styleNew);
                }
                if styles.styleNew != before {
                    crate::diag::log(
                        "stylechanging_fix",
                        &format!(
                            "hwnd=0x{:X} which={which} 0x{before:08X}->0x{:08X}",
                            hwnd.0 as usize, styles.styleNew
                        ),
                    );
                }
            }
        }
        WM_STYLECHANGED => {
            let which = wparam.0 as i32;
            // 自己 `strip_*_bits` 写入触发的嵌套通知：由外层统一纠正与重放，避免递归。
            let own_write = (which == GWL_STYLE.0 && STRIPPING_STYLE.load(Ordering::SeqCst))
                || (which == GWL_EXSTYLE.0 && STRIPPING_EXSTYLE.load(Ordering::SeqCst));
            if style_changed_needs_replay(which, lparam.0) && !own_write {
                let styles = &*(lparam.0 as *const STYLESTRUCT);
                // 复查：样式落地后仍不符（例如未走 STYLECHANGING 路径）时再次纠正，
                // 并让非客户区按新样式重算。
                let needs_fix = if which == GWL_STYLE.0 {
                    let fix = styles.styleNew != normalize_window_style(styles.styleNew);
                    if fix {
                        strip_style_bits(hwnd);
                    }
                    fix
                } else {
                    let fix = styles.styleNew != normalize_window_exstyle(styles.styleNew);
                    if fix {
                        strip_exstyle_bits(hwnd);
                    }
                    fix
                };
                if needs_fix {
                    crate::diag::log(
                        "stylechanged_fix",
                        &format!(
                            "hwnd=0x{:X} which={which} styleNew=0x{:08X}",
                            hwnd.0 as usize, styles.styleNew
                        ),
                    );
                    let _ = SetWindowPos(
                        hwnd,
                        None,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                    );
                }
                // 重放不 gated 在 needs_fix 上：tao 重写完整 GWL_STYLE/GWL_EXSTYLE（如
                // setAlwaysOnTop）后即使已被 STYLECHANGING 规范化，其 SWP_FRAMECHANGED
                // 仍会重置 DWM 属性与 backdrop，必须重新应用（并投递延迟重放兜底）。
                schedule_backdrop_replay(hwnd);
            }
        }
        WM_NCHITTEST => {
            // 去掉 WS_SIZEBOX 后 DefWindowProc 不再把外框边缘当 sizing border 返回 HTLEFT 等，
            // 这里在主窗口收到的命中测试（外框内缩出的 NCC 条带：左/右/下 = frame_thickness，
            // 顶 = 1px @Win11）上自行判断四边/四角并返回缩放码；鼠标按下后系统会带着该
            // HT 码发来 WM_NCLBUTTONDOWN，由上面的 `is_resize_hit → run_resize_loop` 接管。
            subclass_overlay(hwnd);
            let mut rect = RECT::default();
            if GetWindowRect(hwnd, &mut rect).is_ok() {
                let (border_x, border_y) = resize_frame_metrics(hwnd);
                if let Some(hit) = resize_hit_in_rect(
                    rect,
                    get_x_lparam(lparam),
                    get_y_lparam(lparam),
                    border_x,
                    border_y,
                ) {
                    return LRESULT(hit as i32 as isize);
                }
            }
        }
        WM_SETCURSOR => {
            // 去掉 WS_SIZEBOX 后缩放命中由自算 WM_NCHITTEST 给出；系统把该 HT 码
            // （lParam 低 16 位）带到 WM_SETCURSOR，这里显式设置对应缩放光标并
            // 返回 1，否则消息继续传到 tao/DefWindowProc 会把光标重置为普通箭头。
            if set_resize_cursor((lparam.0 & 0xFFFF) as u32) {
                return LRESULT(1);
            }
        }
        WM_NCDESTROY => {
            let _ = KillTimer(Some(hwnd), TASKBAR_RETRY_TIMER_ID);
            REPLAY_PENDING.store(false, Ordering::SeqCst);
            crate::diag::log("wm_ncdestroy", &format!("hwnd=0x{:X}", hwnd.0 as usize));
            if let Some(proc_) = orig.flatten() {
                let _ = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, proc_ as usize as isize);
            }
            return call_original(orig, hwnd, msg, wparam, lparam);
        }
        _ => {}
    }
    call_original(orig, hwnd, msg, wparam, lparam)
}

unsafe extern "system" fn overlay_subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let orig_addr = ORIGINAL_OVERLAY_WNDPROC.load(Ordering::SeqCst);
    let orig = if orig_addr != 0 {
        Some(std::mem::transmute::<isize, WNDPROC>(orig_addr))
    } else {
        None
    };
    match msg {
        WM_NCHITTEST => {
            // 客户区顶部条带（Tauri 的 overlay region 只保留这一条）：命中带内返回 HT*，
            // 否则 HTTRANSPARENT 透传给下方窗口。
            let hit = resize_hit_at(hwnd, lparam).unwrap_or(HTTRANSPARENT as u32);
            return LRESULT(hit as i32 as isize);
        }
        WM_NCLBUTTONDOWN => {
            // wParam 就是系统前一步 WM_NCHITTEST 的命中码（HTTOP/HTTOPLEFT/HTTOPRIGHT），
            // 不再用 lParam 重新计算，避免子窗口坐标与屏幕坐标的歧义。
            let hit = wparam.0 as u32;
            if is_resize_hit(hit) {
                if let Ok(parent) = GetParent(hwnd) {
                    let _ =
                        PostMessageW(Some(parent), WM_NCLBUTTONDOWN, WPARAM(hit as usize), lparam);
                }
                return LRESULT(0);
            }
        }
        WM_SETCURSOR => {
            // overlay 的类注册时没有光标（hCursor = null），系统默认可能给出箭头；
            // 在自身命中带内显式设置对应的缩放光标。
            if (lparam.0 & 0xFFFF) as u32 != HTCLIENT {
                if let Some(hit) = resize_hit_at_cursor(hwnd) {
                    if set_resize_cursor(hit) {
                        return LRESULT(1);
                    }
                }
            }
        }
        WM_NCDESTROY => {
            let _ = OVERLAY_SUBCLASSED_HWND.compare_exchange(
                hwnd.0 as isize,
                0,
                Ordering::SeqCst,
                Ordering::SeqCst,
            );
            if let Some(proc_) = orig.flatten() {
                let _ = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, proc_ as usize as isize);
            }
            return call_original(orig, hwnd, msg, wparam, lparam);
        }
        _ => {}
    }
    call_original(orig, hwnd, msg, wparam, lparam)
}
