//! opgg 测试共用辅助：fixture 读取、临时目录与浮点近似断言。

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;

/// 读取 `src-tauri/tests/fixtures/` 下的真实响应样本（抓取于 2026-12-16 UTC）。
pub(super) fn fixture_text(name: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("fixtures")
        .join(name);
    fs::read_to_string(&path)
        .unwrap_or_else(|err| panic!("读取 fixture 失败 ({}): {err}", path.display()))
}

/// 测试用临时目录，Drop 时清理，绝不触碰真实缓存目录。
pub(super) struct TempDir {
    pub(super) path: PathBuf,
}

impl TempDir {
    pub(super) fn new(tag: &str) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock before unix epoch")
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "tft-overlay-opgg-test-{}-{tag}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&path).expect("create temp dir");
        Self { path }
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

pub(super) fn approx(actual: &Value, expected: f64) {
    let got = actual.as_f64().unwrap_or(f64::NAN);
    assert!(
        (got - expected).abs() < 1e-6,
        "expected {expected}, got {got} ({actual})"
    );
}
