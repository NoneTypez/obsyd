#![forbid(unsafe_code)]
// Do not open an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `--sidecar-self-test <log>`: ping the installed sidecar and exit without a window (ADR 0028, CI).
    if let Some(log) = obsyd_core::sidecar_self_test_log() {
        std::process::exit(obsyd_core::run_sidecar_self_test(&log));
    }
    obsyd_core::run();
}
