//! 轻量诊断日志：追加写入 `%LOCALAPPDATA%\tft-overlay\diag.log`。
//!
//! 仅在关键事件点调用（窗口样式/任务栏/peek 切换等），每条一行，带
//! `[unix_ms pid] event detail`；目录不存在时自动创建，任何失败静默忽略，不影响主流程。

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

static LOG_PATH: OnceLock<Option<PathBuf>> = OnceLock::new();

fn log_path() -> Option<&'static PathBuf> {
    LOG_PATH
        .get_or_init(|| {
            let base = std::env::var_os("LOCALAPPDATA")?;
            let dir = PathBuf::from(base).join("tft-overlay");
            let _ = fs::create_dir_all(&dir);
            Some(dir.join("diag.log"))
        })
        .as_ref()
}

fn unix_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0)
}

/// 把一条事件格式化成单行（换行替换为空格，避免破坏一行一条的日志结构）。
fn format_line(ts_ms: u128, pid: u32, event: &str, detail: &str) -> String {
    let clean = |text: &str| text.replace(['\r', '\n'], " ");
    if detail.is_empty() {
        format!("[{ts_ms} p{pid}] {}\n", clean(event))
    } else {
        format!("[{ts_ms} p{pid}] {} {}\n", clean(event), clean(detail))
    }
}

/// 追加写入一条诊断事件；失败静默。
pub fn log(event: &str, detail: &str) {
    let Some(path) = log_path() else {
        return;
    };
    let line = format_line(unix_ms(), std::process::id(), event, detail);
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(line.as_bytes());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_line_has_timestamp_pid_and_single_line() {
        let line = format_line(123456, 42, "taskbar_addtab_ok", "hwnd=0x1");
        assert_eq!(line, "[123456 p42] taskbar_addtab_ok hwnd=0x1\n");
        let no_detail = format_line(0, 1, "taskbar_created", "");
        assert_eq!(no_detail, "[0 p1] taskbar_created\n");
        let noisy = format_line(7, 2, "evt", "line1\nline2\r\nline3");
        assert_eq!(noisy.matches('\n').count(), 1, "日志必须保持单行");
        assert!(noisy.contains("line1 line2  line3"));
    }
}
