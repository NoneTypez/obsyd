fn main() {
    tauri_build::build();
    embed_common_controls_manifest_in_test_binaries();
}

/// On Windows the test executables of the crate link the whole of Tauri, which calls `TaskDialogIndirect`.
/// That function exists only in Common Controls v6, selected by a manifest. The application executable gets
/// its manifest from `tauri_build`; the test executables have none and fail to start with
/// `STATUS_ENTRYPOINT_NOT_FOUND` (0xc0000139). Embed the manifest into the tests only.
fn embed_common_controls_manifest_in_test_binaries() {
    println!("cargo:rerun-if-changed=windows-test.manifest");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let dir = std::env::var("CARGO_MANIFEST_DIR").expect("cargo sets CARGO_MANIFEST_DIR");
    println!("cargo:rustc-link-arg-tests=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg-tests=/MANIFESTINPUT:{dir}\\windows-test.manifest");
}
