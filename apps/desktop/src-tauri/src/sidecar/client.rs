//! The core's end of the sidecar (ADR 0028): starts the process, sends requests and waits for their answers,
//! answers the sidecar's requests with a handler, and kills the process when it is dropped. One thread reads
//! stdout; writes to stdin go under a lock. The full lifecycle (back-off, events) is X01.

use std::collections::HashMap;
use std::io::{BufReader, Write};
use std::process::{Child, ChildStdin, ChildStdout, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use serde::Deserialize;
use serde_json::{Value, json};

use super::rpc::{self, ErrorCode, MAX_FRAME_BYTES, Message, PROTOCOL_VERSION, RpcError};
use super::{SidecarCommand, SidecarError};

pub const PING_TIMEOUT: Duration = Duration::from_secs(5);

/// Every byte that goes to and comes from the sidecar, for tests that look for secrets in the traffic.
pub type Tap = Arc<Mutex<Vec<u8>>>;

/// Answers the requests the sidecar sends to the core.
pub trait Handler: Send + Sync {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError>;
}

/// Answers nothing: every method is unknown.
pub struct NoHandler;

impl Handler for NoHandler {
    fn handle(&self, _method: &str, _params: Value) -> Result<Value, RpcError> {
        Err(RpcError::new(ErrorCode::MethodNotFound))
    }
}

/// The answer to `ping`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Pong {
    pub protocol: u64,
    pub node: String,
    pub pid: u32,
}

type Reply = Result<Value, SidecarError>;

#[derive(Default)]
struct State {
    pending: HashMap<u64, Sender<Reply>>,
    broken: Option<SidecarError>,
}

struct Pipe {
    stdin: Mutex<ChildStdin>,
    state: Mutex<State>,
    tap: Option<Tap>,
}

impl Pipe {
    fn write(&self, message: &Message) -> Result<(), SidecarError> {
        let line = rpc::encode(message);
        if let Some(tap) = &self.tap {
            tap.lock()
                .unwrap_or_else(PoisonError::into_inner)
                .extend_from_slice(&line);
        }
        let mut stdin = self.stdin.lock().unwrap_or_else(PoisonError::into_inner);
        stdin
            .write_all(&line)
            .and_then(|()| stdin.flush())
            .map_err(|_| SidecarError::Exited)
    }

    fn state(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The pipe is unusable: every waiting call gets the error, and so does every later one.
    fn break_with(&self, error: SidecarError) {
        let mut state = self.state();
        state.broken.get_or_insert(error.clone());
        for (_, waiting) in state.pending.drain() {
            let _ = waiting.send(Err(error.clone()));
        }
    }
}

/// Reads stdout until the end: answers go to their callers, requests to the handler.
fn read_loop(stdout: ChildStdout, pipe: &Pipe, handler: &dyn Handler) {
    let mut reader = BufReader::new(stdout);
    loop {
        let line = match rpc::read_frame(&mut reader, MAX_FRAME_BYTES) {
            Ok(Some(line)) => line,
            Ok(None) => return pipe.break_with(SidecarError::Exited),
            Err(error) => return pipe.break_with(SidecarError::Protocol(error)),
        };
        if let Some(tap) = &pipe.tap {
            let mut tap = tap.lock().unwrap_or_else(PoisonError::into_inner);
            tap.extend_from_slice(&line);
            tap.push(b'\n');
        }
        match rpc::decode(&line) {
            Ok(Message::Request { id, method, params }) => {
                let outcome = handler.handle(&method, params);
                let _ = pipe.write(&Message::Response { id, outcome });
            }
            Ok(Message::Response { id, outcome }) => {
                if let Some(waiting) = pipe.state().pending.remove(&id) {
                    let _ = waiting.send(outcome.map_err(SidecarError::Rpc));
                }
            }
            Err(error) => return pipe.break_with(SidecarError::Protocol(error)),
        }
    }
}

struct Running {
    child: Child,
    pipe: Arc<Pipe>,
    reader: Option<JoinHandle<()>>,
}

impl Running {
    fn spawn(
        command: &SidecarCommand,
        handler: &Arc<dyn Handler>,
        tap: Option<Tap>,
    ) -> Result<Self, SidecarError> {
        let mut child = command
            .to_command()
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| SidecarError::Spawn)?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            let _ = child.kill();
            return Err(SidecarError::Spawn);
        };
        let pipe = Arc::new(Pipe {
            stdin: Mutex::new(stdin),
            state: Mutex::default(),
            tap,
        });
        let (reader_pipe, reader_handler) = (Arc::clone(&pipe), Arc::clone(handler));
        let reader = thread::Builder::new()
            .name("obsyd-sidecar-reader".to_owned())
            .spawn(move || read_loop(stdout, &reader_pipe, reader_handler.as_ref()))
            .map_err(|_| SidecarError::Spawn)?;
        Ok(Self {
            child,
            pipe,
            reader: Some(reader),
        })
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        if let Some(reader) = self.reader.take() {
            let _ = reader.join();
        }
    }
}

/// The sidecar process owned by the core.
pub struct Sidecar {
    command: SidecarCommand,
    handler: Arc<dyn Handler>,
    tap: Option<Tap>,
    running: Running,
    next_id: AtomicU64,
}

impl Sidecar {
    pub fn start(command: SidecarCommand, handler: Arc<dyn Handler>) -> Result<Self, SidecarError> {
        Self::start_tapped(command, handler, None)
    }

    /// Like `start`, and every byte of the traffic is also written to `tap` (tests).
    pub fn start_tapped(
        command: SidecarCommand,
        handler: Arc<dyn Handler>,
        tap: Option<Tap>,
    ) -> Result<Self, SidecarError> {
        let running = Running::spawn(&command, &handler, tap.clone())?;
        Ok(Self {
            command,
            handler,
            tap,
            running,
            next_id: AtomicU64::new(1),
        })
    }

    pub fn pid(&self) -> u32 {
        self.running.child.id()
    }

    /// Sends a request and waits for its answer.
    pub fn call(&self, method: &str, params: Value, timeout: Duration) -> Reply {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let pipe = &self.running.pipe;
        let (sender, receiver) = mpsc::channel();
        {
            let mut state = pipe.state();
            if let Some(error) = &state.broken {
                return Err(error.clone());
            }
            state.pending.insert(id, sender);
        }
        let method = method.to_owned();
        pipe.write(&Message::Request { id, method, params })?;
        match receiver.recv_timeout(timeout) {
            Ok(reply) => reply,
            Err(RecvTimeoutError::Timeout) => {
                pipe.state().pending.remove(&id);
                Err(SidecarError::Timeout)
            }
            Err(RecvTimeoutError::Disconnected) => Err(SidecarError::Exited),
        }
    }

    /// `ping`, and the sidecar must speak protocol v1.
    pub fn ping(&self) -> Result<Pong, SidecarError> {
        let value = self.call("ping", json!({}), PING_TIMEOUT)?;
        let pong: Pong = serde_json::from_value(value).map_err(|_| SidecarError::BadReply)?;
        if pong.protocol != PROTOCOL_VERSION {
            return Err(SidecarError::ProtocolMismatch);
        }
        Ok(pong)
    }

    /// Starts the process again if it has exited or its pipe broke; `true` when it did (spike; X01 adds back-off).
    pub fn ensure_running(&mut self) -> Result<bool, SidecarError> {
        let exited = !matches!(self.running.child.try_wait(), Ok(None));
        let broken = self.running.pipe.state().broken.is_some();
        if !(exited || broken) {
            return Ok(false);
        }
        self.running = Running::spawn(&self.command, &self.handler, self.tap.clone())?;
        Ok(true)
    }
}
