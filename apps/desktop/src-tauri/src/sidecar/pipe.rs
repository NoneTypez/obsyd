//! The stdio pipe to one sidecar process (ADR 0028, 0029). One thread reads stdout: answers go to their callers;
//! a request of the sidecar runs on a thread of its own (at most `MAX_IN_FLIGHT`), so a slow signature never
//! holds up the answers; notifications go to the handler, `log` ones to the stderr log. Writes go under a lock.

use std::collections::HashMap;
use std::io::{BufReader, Write};
use std::process::{ChildStdin, ChildStdout};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;

use serde_json::Value;

use super::rpc::{self, ErrorCode, MAX_FRAME_BYTES, Message, RpcError};
use super::stderr::StderrLog;
use super::{Handler, SidecarError, Tap};

/// Requests of the sidecar handled at the same time; more get `Busy`.
pub const MAX_IN_FLIGHT: usize = 8;

pub(super) type Reply = Result<Value, SidecarError>;

#[derive(Default)]
pub(super) struct State {
    pub pending: HashMap<u64, Sender<Reply>>,
    pub broken: Option<SidecarError>,
}

pub(super) struct Pipe {
    pub stdin: Mutex<ChildStdin>,
    pub state: Mutex<State>,
    pub tap: Option<Tap>,
    pub log: Arc<StderrLog>,
    in_flight: AtomicUsize,
}

/// Leaving a place among the requests in flight (on drop).
pub(super) struct Leave<'a>(&'a AtomicUsize);

impl Drop for Leave<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

/// Takes a place if fewer than `max` are taken.
pub(super) fn try_enter(counter: &AtomicUsize, max: usize) -> bool {
    counter
        .fetch_update(Ordering::AcqRel, Ordering::Acquire, |taken| {
            (taken < max).then_some(taken + 1)
        })
        .is_ok()
}

impl Pipe {
    pub fn new(stdin: ChildStdin, tap: Option<Tap>, log: Arc<StderrLog>) -> Self {
        Self {
            stdin: Mutex::new(stdin),
            state: Mutex::default(),
            tap,
            log,
            in_flight: AtomicUsize::new(0),
        }
    }

    fn record(&self, bytes: &[u8]) {
        if let Some(tap) = &self.tap {
            tap.lock()
                .unwrap_or_else(PoisonError::into_inner)
                .extend_from_slice(bytes);
        }
    }

    pub fn write(&self, message: &Message) -> Result<(), SidecarError> {
        let line = rpc::encode(message);
        self.record(&line);
        let mut stdin = self.stdin.lock().unwrap_or_else(PoisonError::into_inner);
        stdin
            .write_all(&line)
            .and_then(|()| stdin.flush())
            .map_err(|_| SidecarError::Exited)
    }

    pub fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The pipe is unusable: every waiting call gets the error, and so does every later one.
    pub fn break_with(&self, error: SidecarError) {
        let mut state = self.state();
        state.broken.get_or_insert(error.clone());
        for (_, waiting) in state.pending.drain() {
            let _ = waiting.send(Err(error.clone()));
        }
    }
}

/// Answers a request of the sidecar on a thread of its own, or `Busy` when too many are in flight.
fn answer(pipe: &Arc<Pipe>, handler: &Arc<dyn Handler>, id: u64, method: String, params: Value) {
    let busy = || Message::Response {
        id,
        outcome: Err(RpcError::new(ErrorCode::Busy)),
    };
    if !try_enter(&pipe.in_flight, MAX_IN_FLIGHT) {
        let _ = pipe.write(&busy());
        return;
    }
    let (worker_pipe, handler) = (Arc::clone(pipe), Arc::clone(handler));
    let spawned = thread::Builder::new()
        .name("obsyd-sidecar-request".to_owned())
        .spawn(move || {
            let _leave = Leave(&worker_pipe.in_flight);
            let outcome = handler.handle(&method, params);
            let _ = worker_pipe.write(&Message::Response { id, outcome });
        });
    if spawned.is_err() {
        drop(Leave(&pipe.in_flight));
        let _ = pipe.write(&busy());
    }
}

fn deliver(pipe: &Arc<Pipe>, handler: &Arc<dyn Handler>, message: Message) {
    match message {
        Message::Request { id, method, params } => answer(pipe, handler, id, method, params),
        Message::Response { id, outcome } => {
            if let Some(waiting) = pipe.state().pending.remove(&id) {
                let _ = waiting.send(outcome.map_err(SidecarError::Rpc));
            }
        }
        Message::Notification { method, params } if method == "log" => {
            let level = params
                .get("level")
                .and_then(Value::as_str)
                .unwrap_or("info");
            let text = params.get("text").and_then(Value::as_str).unwrap_or("");
            pipe.log.push(&format!("{level}: {text}"));
        }
        Message::Notification { method, params } => handler.notify(&method, params),
    }
}

/// Reads stdout until the end; then the pipe is broken and `on_exit` is called once.
pub(super) fn read_loop(
    stdout: ChildStdout,
    pipe: &Arc<Pipe>,
    handler: &Arc<dyn Handler>,
    on_exit: Option<&(dyn Fn() + Send + Sync)>,
) {
    let mut reader = BufReader::new(stdout);
    let error = loop {
        let line = match rpc::read_frame(&mut reader, MAX_FRAME_BYTES) {
            Ok(Some(line)) => line,
            Ok(None) => break SidecarError::Exited,
            Err(error) => break SidecarError::Protocol(error),
        };
        pipe.record(&line);
        pipe.record(b"\n");
        match rpc::decode(&line) {
            Ok(message) => deliver(pipe, handler, message),
            Err(error) => break SidecarError::Protocol(error),
        }
    };
    pipe.break_with(error);
    if let Some(on_exit) = on_exit {
        on_exit();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn at_most_max_places_are_taken_and_leaving_frees_one() {
        let counter = AtomicUsize::new(0);
        assert!((0..3).all(|_| try_enter(&counter, 3)));
        assert!(!try_enter(&counter, 3));
        drop(Leave(&counter));
        assert_eq!(counter.load(Ordering::Acquire), 2);
        assert!(try_enter(&counter, 3));
    }
}
