//! Node for the sidecar tests: the `node` of this machine (the version of `.nvmrc` in `pnpm check`) and the
//! TypeScript source of the sidecar, which Node 26 runs without a build.

use std::path::PathBuf;
use std::process::Command;

use obsyd_core::sidecar::SidecarCommand;

/// The absolute path of `node` (the sidecar command clears the environment, so `PATH` cannot be used).
pub fn node_path() -> PathBuf {
    let output = Command::new("node")
        .args(["-p", "process.execPath"])
        .output()
        .expect("node is on PATH");
    assert!(output.status.success(), "node -p failed");
    PathBuf::from(String::from_utf8(output.stdout).expect("utf-8").trim())
}

pub fn repository() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..")
}

pub fn sidecar_main() -> PathBuf {
    repository()
        .join("packages")
        .join("sidecar")
        .join("src")
        .join("main.ts")
}

/// The real sidecar from source.
pub fn dev_sidecar() -> SidecarCommand {
    SidecarCommand::new(node_path(), vec![sidecar_main().into_os_string()])
}

/// A stand-in sidecar: Node running `script` inline.
pub fn inline(script: &str) -> SidecarCommand {
    SidecarCommand::new(node_path(), vec!["-e".into(), script.into()])
}

/// Whether a process with this id still runs.
pub fn process_alive(pid: u32) -> bool {
    if cfg!(windows) {
        let output = Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/NH"])
            .output()
            .expect("tasklist runs");
        String::from_utf8_lossy(&output.stdout).contains(&pid.to_string())
    } else {
        Command::new("kill")
            .args(["-0", &pid.to_string()])
            .output()
            .is_ok_and(|output| output.status.success())
    }
}

/// Kills a process from outside, as a crash would.
pub fn kill_from_outside(pid: u32) {
    let status = if cfg!(windows) {
        Command::new("taskkill")
            .args(["/F", "/PID", &pid.to_string()])
            .output()
    } else {
        Command::new("kill").args(["-9", &pid.to_string()]).output()
    };
    assert!(status.is_ok_and(|output| output.status.success()));
}
