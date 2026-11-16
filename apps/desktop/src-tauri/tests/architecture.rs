//! Architecture rules of the core, checked on the source files (docs/architecture: "Rules of dependencies").

use std::fs;
use std::path::{Path, PathBuf};

const MODULES: [&str; 8] = [
    "commands", "db", "limits", "notify", "runs", "sidecar", "signer", "vault",
];
const MAX_RUST_FILE_LINES: usize = 400;

fn src() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src")
}

fn rust_files(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for entry in fs::read_dir(dir).expect("source directory is readable") {
        let path = entry.expect("directory entry is readable").path();
        if path.is_dir() {
            found.extend(rust_files(&path));
        } else if path.extension().is_some_and(|ext| ext == "rs") {
            found.push(path);
        }
    }
    found.sort();
    found
}

#[test]
fn the_core_has_exactly_the_eight_modules_of_the_architecture() {
    let mut found: Vec<String> = fs::read_dir(src())
        .expect("source directory is readable")
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_dir())
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    found.sort();
    assert_eq!(found, MODULES);
    for module in MODULES {
        assert!(
            src().join(module).join("mod.rs").is_file(),
            "{module} has no mod.rs"
        );
    }
}

#[test]
fn both_crate_roots_forbid_unsafe_code() {
    for root in ["lib.rs", "main.rs"] {
        let text = fs::read_to_string(src().join(root)).expect("crate root is readable");
        assert!(
            text.contains("#![forbid(unsafe_code)]"),
            "{root} does not forbid unsafe code"
        );
    }
}

#[test]
fn no_source_file_uses_the_unsafe_keyword() {
    for file in rust_files(&src()) {
        let text = fs::read_to_string(&file).expect("source file is readable");
        let code = text
            .lines()
            .filter(|line| {
                !line.trim_start().starts_with("//") && !line.contains("forbid(unsafe_code)")
            })
            .collect::<Vec<_>>()
            .join("\n");
        assert!(
            !code
                .split(|c: char| !c.is_alphanumeric() && c != '_')
                .any(|word| word == "unsafe"),
            "{} contains `unsafe`",
            file.display()
        );
    }
}

#[test]
fn no_rust_file_is_longer_than_the_limit() {
    let mut files = rust_files(&src());
    files.extend(rust_files(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("tests"),
    ));
    for file in files {
        let lines = fs::read_to_string(&file)
            .expect("source file is readable")
            .lines()
            .count();
        assert!(
            lines <= MAX_RUST_FILE_LINES,
            "{} has {lines} lines (limit {MAX_RUST_FILE_LINES})",
            file.display()
        );
    }
}
