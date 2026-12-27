mod db;
mod diag;
mod local;
mod opgg;
mod opgg_mcp;
#[cfg(windows)]
mod peek_window;
#[cfg(windows)]
mod popup_surface;
mod simulator;
mod single_instance;
#[cfg(windows)]
mod snap_guard;
#[cfg(windows)]
mod tray;
#[cfg(windows)]
mod window_chrome;

use tauri::Manager;

pub fn run() {
    single_instance::ensure_single_instance();

    #[cfg(windows)]
    let builder = tauri::Builder::default().manage(peek_window::PeekState::default());
    #[cfg(not(windows))]
    let builder = tauri::Builder::default();

    builder
        .setup(|app| {
            #[cfg(windows)]
            {
                diag::log("app_setup", "begin");
                if let Some(window) = app.get_webview_window("main") {
                    if let Ok(hwnd) = window.hwnd() {
                        diag::log(
                            "app_setup_main_hwnd",
                            &format!("hwnd=0x{:X}", hwnd.0 as usize),
                        );
                        window_chrome::apply_window_chrome(hwnd);
                        window_chrome::hide_from_alt_tab(hwnd);
                        snap_guard::install(hwnd);
                        // 最终样式已确定（含 snap_guard 的纠正）后再应用 DWM 属性与
                        // 透明/亚克力，并补任务栏按钮：任何更早的应用都会被随后的
                        // SWP_FRAMECHANGED 重置。
                        window_chrome::finalize_window_chrome(hwnd);
                    }
                }
                // 贴顶收起的独立 20px 指示条窗口（隐藏创建）；失败不 panic，只记录并继续。
                if let Err(err) = peek_window::create_peek_window(app.handle()) {
                    diag::log("peek_create_fail", &err);
                    eprintln!("[peek_window] {err}");
                }
                // 托盘右键自绘菜单窗口（隐藏创建）；失败不 panic，只记录并继续。
                if let Err(err) = tray::create_tray_menu_window(app.handle()) {
                    diag::log("tray_menu_create_fail", &err);
                    eprintln!("[tray] {err}");
                }
                // 系统托盘图标（左键显示主窗口，右键打开自绘菜单）。
                if let Err(err) = tray::create_tray(app.handle()) {
                    diag::log("tray_create_fail", &err);
                    eprintln!("[tray] {err}");
                }
            }
            #[cfg(not(windows))]
            let _ = app;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                match window.label() {
                    "peek" => {
                        // 指示条不可单独关闭：只隐藏，主窗口保持原样；不得销毁 peek 留下
                        // 隐藏的主窗口或让进程误退。
                        api.prevent_close();
                        let _ = window.hide();
                        #[cfg(windows)]
                        if let Ok(hwnd) = window.hwnd() {
                            popup_surface::reapply_popup_hwnd_style(hwnd);
                        }
                    }
                    "tray-menu" => {
                        // 自绘托盘菜单不可单独关闭：只隐藏，下次右键重新定位并显示。
                        api.prevent_close();
                        let _ = window.hide();
                        #[cfg(windows)]
                        if let Ok(hwnd) = window.hwnd() {
                            popup_surface::reapply_popup_hwnd_style(hwnd);
                        }
                    }
                    _ => {
                        // Windows：按退出状态与托盘开关决定关闭行为（见 tray::close_action）。
                        #[cfg(windows)]
                        match tray::close_action(tray::is_exiting(), tray::is_tray_enabled()) {
                            // 真正退出流程已接管（托盘菜单「退出」）：不再拦截关闭，交给退出/销毁。
                            tray::CloseAction::AllowClose => return,
                            // 托盘图标已禁用：关闭主窗口 = 真正退出（清理 peek → 隐藏主窗口 → 退出）。
                            tray::CloseAction::ExitApp => {
                                api.prevent_close();
                                tray::quit_app(window.app_handle(), "close_no_tray");
                                return;
                            }
                            tray::CloseAction::HideToTray => {}
                        }
                        // 主窗口关闭按钮改为隐藏到托盘（不退出）：先收起 peek 并复位 PeekState，
                        // 避免主窗口隐藏后小条还挂着；真正退出仅由托盘菜单「退出」或禁用托盘后
                        // 关闭主窗口触发。
                        api.prevent_close();
                        #[cfg(windows)]
                        tray::hide_peek_for_close(window.app_handle());
                        let _ = window.hide();
                        diag::log("close_to_tray", "main hidden");
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            opgg::opgg_comps,
            opgg::opgg_comp_detail,
            opgg::opgg_champions,
            opgg::opgg_champion_detail,
            opgg::opgg_augments,
            opgg::opgg_items_guide,
            opgg::opgg_item_stats,
            opgg::opgg_item_detail,
            opgg::opgg_read_cache,
            local::favorites_list,
            local::favorites_save,
            local::favorites_remove,
            simulator::simulator_plan_list,
            simulator::simulator_plan_save,
            simulator::simulator_plan_rename,
            simulator::simulator_plan_delete,
            db::settings_get,
            db::settings_set,
            opgg_mcp::opgg_item_champions,
            #[cfg(windows)]
            peek_window::enter_peek,
            #[cfg(windows)]
            peek_window::expand_from_peek,
            #[cfg(windows)]
            tray::tray_show_main,
            #[cfg(windows)]
            tray::tray_quit,
            #[cfg(windows)]
            tray::tray_menu_hide,
            #[cfg(windows)]
            tray::tray_set_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
