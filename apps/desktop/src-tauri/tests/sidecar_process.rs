//! The core starts the Node sidecar, owns it and talks to it (T00f, ADR 0028): the real sidecar from source and
//! inline stand-ins for broken ones. The full lifecycle is X01; this is the spike.

mod common;

use std::io::Read;
use std::process::Stdio;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use common::node::{dev_sidecar, inline, kill_from_outside, process_alive};
use obsyd_core::sidecar::rpc::{ErrorCode, FrameError, RpcError};
use obsyd_core::sidecar::{NoHandler, Sidecar, SidecarError};
use serde_json::json;

const CALL: Duration = Duration::from_secs(10);

fn start(command: obsyd_core::sidecar::SidecarCommand) -> Sidecar {
    Sidecar::start(command, Arc::new(NoHandler)).expect("the sidecar starts")
}

fn wait_until(mut done: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + Duration::from_secs(10);
    while Instant::now() < deadline {
        if done() {
            return true;
        }
        thread::sleep(Duration::from_millis(50));
    }
    false
}

#[test]
fn the_sidecar_starts_and_answers_ping_with_protocol_1() {
    let sidecar = start(dev_sidecar());
    let pong = sidecar.ping().expect("pong");
    assert_eq!(pong.protocol, 1);
    assert!(pong.node.starts_with("v26."), "{}", pong.node);
    assert_eq!(pong.pid, sidecar.pid());
}

#[test]
fn an_unknown_method_comes_back_as_a_typed_error() {
    let sidecar = start(dev_sidecar());
    let result = sidecar.call("no.such.method", json!({}), CALL);
    assert_eq!(
        result,
        Err(SidecarError::Rpc(RpcError::new(ErrorCode::MethodNotFound)))
    );
}

#[test]
fn dropping_the_sidecar_ends_the_process() {
    let sidecar = start(dev_sidecar());
    sidecar.ping().expect("pong");
    let pid = sidecar.pid();
    assert!(process_alive(pid));
    drop(sidecar);
    assert!(wait_until(|| !process_alive(pid)), "{pid} still runs");
}

#[test]
fn the_sidecar_exits_by_itself_when_the_core_goes_away() {
    // The core crashed: its end of stdin closes. The sidecar must not stay behind.
    let mut child = dev_sidecar()
        .to_command()
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawns");
    drop(child.stdin.take());
    let mut status = None;
    assert!(wait_until(|| {
        status = child.try_wait().expect("try_wait");
        status.is_some()
    }));
    assert!(status.expect("exited").success());
}

#[test]
fn a_crashed_sidecar_is_started_again() {
    let mut sidecar = start(dev_sidecar());
    sidecar.ping().expect("pong");
    assert_eq!(sidecar.ensure_running(), Ok(false));
    let first = sidecar.pid();
    kill_from_outside(first);
    // Until the core reaps it the killed process is a zombie, so `kill -0` still sees it: wait for what the
    // core sees instead, the end of the pipe.
    assert!(wait_until(
        || sidecar.call("ping", json!({}), CALL) == Err(SidecarError::Exited)
    ));
    assert_eq!(sidecar.ensure_running(), Ok(true));
    assert_ne!(sidecar.pid(), first);
    assert_eq!(sidecar.ping().expect("pong after restart").protocol, 1);
}

#[test]
fn garbage_and_overlong_lines_from_the_sidecar_are_typed_errors() {
    let garbage = start(inline(
        "process.stdout.write('garbage\\n'); setInterval(() => {}, 1000)",
    ));
    assert_eq!(
        garbage.ping().map(|_| ()),
        Err(SidecarError::Protocol(FrameError::NotJson))
    );
    let long = start(inline(
        "process.stdout.write('x'.repeat(1100000)); setInterval(() => {}, 1000)",
    ));
    assert_eq!(
        long.ping().map(|_| ()),
        Err(SidecarError::Protocol(FrameError::TooLong))
    );
}

#[test]
fn a_sidecar_of_another_protocol_version_is_refused() {
    let script = "require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => { \
        const { id } = JSON.parse(line); \
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { protocol: 2, node: process.version, pid: process.pid } }) + '\\n'); })";
    let sidecar = start(inline(script));
    assert_eq!(
        sidecar.ping().map(|_| ()),
        Err(SidecarError::ProtocolMismatch)
    );
}

#[test]
fn the_sidecar_gets_an_empty_environment() {
    let script = "process.stdout.write(JSON.stringify(Object.keys(process.env)))";
    let mut child = inline(script)
        .to_command()
        .stdout(Stdio::piped())
        .spawn()
        .expect("spawns");
    let mut out = String::new();
    child
        .stdout
        .take()
        .expect("stdout")
        .read_to_string(&mut out)
        .expect("reads");
    child.wait().expect("waits");
    let keys: Vec<String> = serde_json::from_str(&out).expect("json");
    // Windows: what Node needs, passed on purpose. macOS: CoreFoundation adds its text encoding to every
    // process at start (`env -i node` shows it too); it is not taken from the core.
    let allowed: &[&str] = if cfg!(windows) {
        &["SystemRoot", "TEMP", "TMP"]
    } else if cfg!(target_os = "macos") {
        &["__CF_USER_TEXT_ENCODING"]
    } else {
        &[]
    };
    for key in &keys {
        assert!(allowed.contains(&key.as_str()), "the sidecar sees {key}");
    }
}

#[test]
fn the_self_test_flag_names_the_log_file() {
    use obsyd_core::sidecar::self_test_log;
    let args = |list: &[&str]| {
        list.iter()
            .map(std::ffi::OsString::from)
            .collect::<Vec<_>>()
    };
    assert_eq!(
        self_test_log(args(&["OBSYD", "--sidecar-self-test", "ping.log"])),
        Some(std::path::PathBuf::from("ping.log"))
    );
    assert_eq!(self_test_log(args(&["OBSYD"])), None);
    assert_eq!(self_test_log(args(&["OBSYD", "--sidecar-self-test"])), None);
}

#[test]
fn the_self_test_pings_the_sidecar_and_writes_the_result() {
    use obsyd_core::sidecar::self_test;
    let scratch = common::Scratch::new();
    let log = scratch.file("ping.log");
    assert_eq!(self_test(Ok(dev_sidecar()), &log), 0);
    let line = std::fs::read_to_string(&log).expect("the log is written");
    assert!(
        line.starts_with("sidecar ping ok: protocol=1 node=v26."),
        "{line}"
    );
    // Z04: the self-test also proves the browser library and the plugin loader are where the sidecar finds them.
    assert!(
        line.trim_end().ends_with(" playwright=1.65.0 loader=ok"),
        "{line}"
    );
    let missing = scratch.file("missing.log");
    assert_eq!(self_test(Err(SidecarError::Missing), &missing), 1);
    let line = std::fs::read_to_string(&missing).expect("the log is written");
    assert_eq!(line, "sidecar ping failed: the sidecar is not installed\n");
}
