//! `OBSYD --sidecar-self-test <log>` (ADR 0028): proves that an installed application starts its sidecar. The
//! application starts Node, pings it, writes one line to the log file and exits; no window opens. CI runs it on the
//! installed application of both systems.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use super::{NoHandler, Sidecar, SidecarCommand, SidecarError};

pub const SELF_TEST_FLAG: &str = "--sidecar-self-test";

/// The log file named after the flag, if the application was started for the self-test.
pub fn self_test_log(args: impl IntoIterator<Item = OsString>) -> Option<PathBuf> {
    let mut args = args.into_iter().skip_while(|arg| arg != SELF_TEST_FLAG);
    args.next()?;
    args.next().map(PathBuf::from)
}

fn ping(command: Result<SidecarCommand, SidecarError>) -> Result<String, SidecarError> {
    let started = Instant::now();
    let sidecar = Sidecar::start(command?, Arc::new(NoHandler))?;
    let pong = sidecar.ping()?;
    Ok(format!(
        "sidecar ping ok: protocol={} node={} pid={} elapsed_ms={}\n",
        pong.protocol,
        pong.node,
        pong.pid,
        started.elapsed().as_millis()
    ))
}

/// Pings the sidecar, writes the outcome to `log` and returns the exit code (0 when the sidecar answered).
pub fn self_test(command: Result<SidecarCommand, SidecarError>, log: &Path) -> i32 {
    let (line, code) = match ping(command) {
        Ok(line) => (line, 0),
        Err(error) => (format!("sidecar ping failed: {error}\n"), 1),
    };
    match std::fs::write(log, line) {
        Ok(()) => code,
        Err(_) => 2,
    }
}
