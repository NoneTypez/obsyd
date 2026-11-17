//! X01 (ADR 0029): calls never hang on a crashed sidecar, requests of the sidecar do not block the reader,
//! stderr goes to a bounded log, notifications reach the core. Stand-in sidecars are inline Node scripts.

mod common;

use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use common::node::{inline, kill_from_outside};
use obsyd_core::sidecar::rpc::RpcError;
use obsyd_core::sidecar::{Handler, NoHandler, Sidecar, SidecarError, StderrLog};
use serde_json::{Value, json};

fn wait_until(mut done: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + Duration::from_secs(10);
    while Instant::now() < deadline {
        if done() {
            return true;
        }
        thread::sleep(Duration::from_millis(20));
    }
    false
}

/// A sidecar that reads everything and answers nothing.
const SILENT: &str = "process.stdin.resume(); setInterval(() => {}, 1000)";

#[test]
fn every_waiting_call_fails_at_once_when_the_sidecar_dies() {
    let sidecar = Arc::new(Sidecar::start(inline(SILENT), Arc::new(NoHandler)).expect("starts"));
    let callers: Vec<_> = (0..5)
        .map(|_| {
            let sidecar = Arc::clone(&sidecar);
            thread::spawn(move || {
                let started = Instant::now();
                let result = sidecar.call("hang", json!({}), Duration::from_secs(60));
                (result, started.elapsed())
            })
        })
        .collect();
    thread::sleep(Duration::from_millis(300));
    kill_from_outside(sidecar.pid());
    for caller in callers {
        let (result, waited) = caller.join().expect("joins");
        assert_eq!(result, Err(SidecarError::Exited));
        assert!(waited < Duration::from_secs(10), "waited {waited:?}");
    }
}

/// Blocks `slow` until released; tells the test when it started.
struct SlowHandler {
    entered: Mutex<Sender<()>>,
    release: Mutex<Receiver<()>>,
}

impl Handler for SlowHandler {
    fn handle(&self, method: &str, _params: Value) -> Result<Value, RpcError> {
        if method == "slow" {
            let _ = self
                .entered
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .send(());
            let _ = self
                .release
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .recv();
        }
        Ok(json!(null))
    }
}

/// Asks the core for `slow` at once, then answers `ping` like the real sidecar.
const ASKS_SLOW: &str = "const rl = require('node:readline').createInterface({ input: process.stdin }); \
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'slow', params: {} }) + '\\n'); \
    rl.on('line', (line) => { const m = JSON.parse(line); if (m.method === 'ping') \
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocol: 1, node: process.version, pid: process.pid } }) + '\\n'); })";

#[test]
fn a_slow_request_of_the_sidecar_does_not_block_the_answers() {
    let (entered_tx, entered) = mpsc::channel();
    let (release, release_rx) = mpsc::channel();
    let handler = SlowHandler {
        entered: Mutex::new(entered_tx),
        release: Mutex::new(release_rx),
    };
    let sidecar = Sidecar::start(inline(ASKS_SLOW), Arc::new(handler)).expect("starts");
    entered
        .recv_timeout(Duration::from_secs(10))
        .expect("the handler runs");
    // The handler is still busy with `slow`; the reader must go on reading.
    assert_eq!(sidecar.ping().expect("pong while busy").protocol, 1);
    release.send(()).expect("releases");
}

#[test]
fn the_stderr_of_the_sidecar_is_kept_in_a_bounded_log() {
    let script = "for (let i = 0; i < 300; i++) process.stderr.write(i + ' ' + 'x'.repeat(2000) + '\\n'); \
        setInterval(() => {}, 1000)";
    let sidecar = Sidecar::start(inline(script), Arc::new(NoHandler)).expect("starts");
    assert!(wait_until(|| sidecar
        .stderr_tail()
        .last()
        .is_some_and(|line| line.starts_with("299 "))));
    let tail = sidecar.stderr_tail();
    assert_eq!(tail.len(), StderrLog::MAX_LINES);
    assert!(
        tail.iter()
            .all(|line| line.len() <= StderrLog::MAX_LINE_BYTES)
    );
    assert!(tail[0].starts_with("100 "), "{}", &tail[0][..8]);
}

/// Records the notifications it gets.
#[derive(Default)]
struct Recorder(Mutex<Vec<(String, Value)>>);

impl Handler for Recorder {
    fn handle(&self, _method: &str, _params: Value) -> Result<Value, RpcError> {
        Ok(json!(null))
    }

    fn notify(&self, method: &str, params: Value) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push((method.to_owned(), params));
    }
}

#[test]
fn notifications_reach_the_core_and_log_lines_go_to_the_log() {
    let script = "const n = (method, params) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\\n'); \
        n('log', { level: 'info', text: 'adapter ready' }); n('result', { ok: true }); setInterval(() => {}, 1000)";
    let recorder = Arc::new(Recorder::default());
    let sidecar =
        Sidecar::start(inline(script), Arc::clone(&recorder) as Arc<dyn Handler>).expect("starts");
    assert!(wait_until(|| !recorder
        .0
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .is_empty()));
    let got = recorder
        .0
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .clone();
    assert_eq!(got, vec![("result".to_owned(), json!({"ok": true}))]);
    assert!(wait_until(|| sidecar
        .stderr_tail()
        .contains(&"info: adapter ready".to_owned())));
}
