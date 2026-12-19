//! 后端单文件行数上限检查：`src/` 与 `tests/` 下所有自写 `.rs` 文件必须 ≤ 500 行。
//!
//! 失败时列出全部超限文件及行数（`相对路径: 行数`），便于直接定位拆分目标。
//! 只统计 `.rs`；`tests/fixtures/*.txt` 等数据样本不参与。

use std::fs;
use std::path::{Path, PathBuf};

const MAX_LINES: usize = 500;

fn collect_rs_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_rs_files(&path, out);
        } else if path.extension().and_then(|ext| ext.to_str()) == Some("rs") {
            out.push(path);
        }
    }
}

fn collect_violations(root: &Path, dir: &Path, violations: &mut Vec<String>) {
    let mut files = Vec::new();
    collect_rs_files(dir, &mut files);
    for file in files {
        let Ok(text) = fs::read_to_string(&file) else {
            continue;
        };
        let lines = text.lines().count();
        if lines > MAX_LINES {
            let relative = file.strip_prefix(root).unwrap_or(&file);
            violations.push(format!("{}: {lines}", relative.display()));
        }
    }
}

#[test]
fn rust_sources_stay_within_500_lines() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut violations = Vec::new();
    collect_violations(manifest_dir, &manifest_dir.join("src"), &mut violations);
    collect_violations(manifest_dir, &manifest_dir.join("tests"), &mut violations);
    violations.sort();
    assert!(
        violations.is_empty(),
        "以下 Rust 源文件超过 {MAX_LINES} 行，请拆分：\n{}",
        violations.join("\n")
    );
}
