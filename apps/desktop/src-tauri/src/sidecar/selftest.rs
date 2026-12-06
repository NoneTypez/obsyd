//! `OBSYD --sidecar-self-test <log>` (ADR 0028): proves that an installed application starts its sidecar. The
//! application starts Node, pings it, writes one line to the log file and exits; no window opens. CI runs it on the
//! installed application of both systems. Since Z04 (ADR 0112) it also asks `self.check` whether the browser library
//! and the plugin loader are in the resources, so a bundle that left them out fails its self-test.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::json;

use super::{NoHandler, Pong, Sidecar, SidecarCommand, SidecarError};

pub const SELF_TEST_FLAG: &str = "--sidecar-self-test";

/// The log file named after the flag, if the application was started for the self-test.
pub fn self_test_log(args: impl IntoIterator<Item = OsString>) -> Option<PathBuf> {
    let mut args = args.into_iter().skip_while(|arg| arg != SELF_TEST_FLAG);
    args.next()?;
    args.next().map(PathBuf::from)
}

/// What `self.check` answers: the playwright-core version (none when it does not load) and the plugin loader.
#[derive(Debug, Deserialize)]
struct Parts {
    playwright: Option<String>,
    loader: bool,
}

/// Importing playwright-core reads a large module on a cold disk.
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);

fn line_of(pong: &Pong, parts: &Parts, elapsed_ms: u128) -> (String, i32) {
    let playwright = parts.playwright.as_deref().unwrap_or("missing");
    let loader = if parts.loader { "ok" } else { "missing" };
    if parts.playwright.is_none() || !parts.loader {
        return (
            format!("sidecar check failed: playwright={playwright} loader={loader}\n"),
            1,
        );
    }
    let line = format!(
        "sidecar ping ok: protocol={} node={} pid={} elapsed_ms={elapsed_ms} playwright={playwright} loader={loader}\n",
        pong.protocol, pong.node, pong.pid
    );
    (line, 0)
}

fn ping(command: Result<SidecarCommand, SidecarError>) -> Result<(String, i32), SidecarError> {
    let started = Instant::now();
    let sidecar = Sidecar::start(command?, Arc::new(NoHandler))?;
    let pong = sidecar.ping()?;
    let value = sidecar.call("self.check", json!({}), CHECK_TIMEOUT)?;
    let parts: Parts = serde_json::from_value(value).map_err(|_| SidecarError::BadReply)?;
    Ok(line_of(&pong, &parts, started.elapsed().as_millis()))
}

/// Pings the sidecar, writes the outcome to `log` and returns the exit code (0 when the sidecar answered).
pub fn self_test(command: Result<SidecarCommand, SidecarError>, log: &Path) -> i32 {
    let (line, code) = match ping(command) {
        Ok(outcome) => outcome,
        Err(error) => (format!("sidecar ping failed: {error}\n"), 1),
    };
    match std::fs::write(log, line) {
        Ok(()) => code,
        Err(_) => 2,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pong() -> Pong {
        Pong {
            protocol: 1,
            node: "v26.13.1".into(),
            pid: 7,
        }
    }

    #[test]
    fn a_whole_install_pings_ok_with_its_parts() {
        let parts = Parts {
            playwright: Some("1.65.0".into()),
            loader: true,
        };
        let (line, code) = line_of(&pong(), &parts, 12);
        assert_eq!(code, 0);
        assert_eq!(
            line,
            "sidecar ping ok: protocol=1 node=v26.13.1 pid=7 elapsed_ms=12 playwright=1.65.0 loader=ok\n"
        );
    }

    #[test]
    fn a_missing_part_fails_the_self_test() {
        let parts = Parts {
            playwright: None,
            loader: true,
        };
        assert_eq!(
            line_of(&pong(), &parts, 12),
            (
                "sidecar check failed: playwright=missing loader=ok\n".into(),
                1
            )
        );
        let parts = Parts {
            playwright: Some("1.65.0".into()),
            loader: false,
        };
        assert_eq!(line_of(&pong(), &parts, 12).1, 1);
    }
}
