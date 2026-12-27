#[cfg(windows)]
pub fn ensure_single_instance() {
    use windows::core::w;
    use windows::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError};
    use windows::Win32::System::Threading::CreateMutexW;
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowW, IsIconic, SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
    };

    // Global mutex name; "Local\" scopes it to the current session.
    const MUTEX_NAME: windows::core::PCWSTR = w!("Local\\TFTOverlay_SingleInstance");

    unsafe {
        let handle = match CreateMutexW(None, false, MUTEX_NAME) {
            Ok(h) => h,
            Err(err) => {
                // If mutex creation fails, do not block app startup.
                eprintln!("[single_instance] CreateMutexW failed: {err}");
                return;
            }
        };

        if GetLastError() == ERROR_ALREADY_EXISTS {
            // Another instance is already running. Best-effort: bring its main window to front.
            if let Ok(hwnd) = FindWindowW(None, w!("TFT 助手")) {
                if !hwnd.0.is_null() {
                    if IsIconic(hwnd).as_bool() {
                        let _ = ShowWindow(hwnd, SW_RESTORE);
                    } else {
                        let _ = ShowWindow(hwnd, SW_SHOW);
                    }
                    let _ = SetForegroundWindow(hwnd);
                }
            }
            std::process::exit(0);
        }

        // Keep the mutex handle alive for the lifetime of this process.
        // (HANDLE is Copy in windows-rs; we intentionally never close it.)
        std::mem::forget(handle);
    }
}

#[cfg(not(windows))]
pub fn ensure_single_instance() {}
