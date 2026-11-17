//! One sidecar process owned by the core (ADR 0028, 0029): started with an empty environment, spoken to over the
//! pipe, its stderr kept in a bounded log, killed when dropped. The supervisor (`supervisor.rs`) starts it again
//! after a crash.

use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use serde::Deserialize;
use serde_json::{Value, json};

use super::pipe::{self, Pipe, Reply};
use super::rpc::{ErrorCode, Message, PROTOCOL_VERSION, RpcError};
use super::stderr::StderrLog;
use super::{SidecarCommand, SidecarError};

pub const PING_TIMEOUT: Duration = Duration::from_secs(5);

/// Every byte that goes to and comes from the sidecar, for tests that look for secrets in the traffic.
pub type Tap = Arc<Mutex<Vec<u8>>>;

/// Answers the requests the sidecar sends to the core, and takes its notifications.
pub trait Handler: Send + Sync {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError>;

    /// A notification of the sidecar (no answer). Unknown ones are ignored.
    fn notify(&self, _method: &str, _params: Value) {}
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

/// How a process is started besides its command and handler.
#[derive(Default)]
pub struct SidecarOptions {
    pub tap: Option<Tap>,
    /// Shared by the processes of one supervisor, so the log survives a restart.
    pub log: Option<Arc<StderrLog>>,
    /// Called once on the reader thread when the pipe breaks (the process exited or broke the protocol).
    pub on_exit: Option<Box<dyn Fn() + Send + Sync>>,
}

/// The sidecar process owned by the core.
pub struct Sidecar {
    child: Child,
    pipe: Arc<Pipe>,
    reader: Option<JoinHandle<()>>,
    next_id: AtomicU64,
    command: SidecarCommand,
    handler: Arc<dyn Handler>,
    tap: Option<Tap>,
}

impl Sidecar {
    pub fn start(command: SidecarCommand, handler: Arc<dyn Handler>) -> Result<Self, SidecarError> {
        Self::start_with(command, handler, SidecarOptions::default())
    }

    /// Like `start`, and every byte of the traffic is also written to `tap` (tests).
    pub fn start_tapped(
        command: SidecarCommand,
        handler: Arc<dyn Handler>,
        tap: Option<Tap>,
    ) -> Result<Self, SidecarError> {
        let options = SidecarOptions {
            tap,
            ..SidecarOptions::default()
        };
        Self::start_with(command, handler, options)
    }

    pub fn start_with(
        command: SidecarCommand,
        handler: Arc<dyn Handler>,
        options: SidecarOptions,
    ) -> Result<Self, SidecarError> {
        let mut child = command
            .to_command()
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| SidecarError::Spawn)?;
        let (Some(stdin), Some(stdout), Some(stderr)) =
            (child.stdin.take(), child.stdout.take(), child.stderr.take())
        else {
            let _ = child.kill();
            return Err(SidecarError::Spawn);
        };
        let log = options.log.unwrap_or_default();
        let drain_log = Arc::clone(&log);
        let drained = thread::Builder::new()
            .name("obsyd-sidecar-stderr".to_owned())
            .spawn(move || drain_log.drain(stderr));
        drop(drained);
        let pipe = Arc::new(Pipe::new(stdin, options.tap.clone(), log));
        let (reader_pipe, reader_handler) = (Arc::clone(&pipe), Arc::clone(&handler));
        let on_exit = options.on_exit;
        let reader = thread::Builder::new()
            .name("obsyd-sidecar-reader".to_owned())
            .spawn(move || {
                pipe::read_loop(stdout, &reader_pipe, &reader_handler, on_exit.as_deref());
            })
            .map_err(|_| SidecarError::Spawn)?;
        Ok(Self {
            child,
            pipe,
            reader: Some(reader),
            next_id: AtomicU64::new(1),
            command,
            handler,
            tap: options.tap,
        })
    }

    pub fn pid(&self) -> u32 {
        self.child.id()
    }

    /// The last lines of stderr (and of `log` notifications).
    pub fn stderr_tail(&self) -> Vec<String> {
        self.pipe.log.tail()
    }

    /// Whether the pipe is broken: the process exited or broke the protocol.
    pub fn is_broken(&self) -> bool {
        self.pipe.state().broken.is_some()
    }

    /// Sends a request and waits for its answer.
    pub fn call(&self, method: &str, params: Value, timeout: Duration) -> Reply {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (sender, receiver) = mpsc::channel();
        {
            let mut state = self.pipe.state();
            if let Some(error) = &state.broken {
                return Err(error.clone());
            }
            state.pending.insert(id, sender);
        }
        let method = method.to_owned();
        self.pipe.write(&Message::Request { id, method, params })?;
        match receiver.recv_timeout(timeout) {
            Ok(reply) => reply,
            Err(RecvTimeoutError::Timeout) => {
                self.pipe.state().pending.remove(&id);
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

    /// Starts the process again if it has exited or its pipe broke; `true` when it did (T00f spike; the
    /// supervisor does this with a back-off).
    pub fn ensure_running(&mut self) -> Result<bool, SidecarError> {
        let exited = !matches!(self.child.try_wait(), Ok(None));
        if !(exited || self.is_broken()) {
            return Ok(false);
        }
        let options = SidecarOptions {
            tap: self.tap.clone(),
            log: Some(Arc::clone(&self.pipe.log)),
            on_exit: None,
        };
        let fresh = Self::start_with(self.command.clone(), Arc::clone(&self.handler), options)?;
        *self = fresh;
        Ok(true)
    }
}

impl Drop for Sidecar {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        if let Some(reader) = self.reader.take() {
            // The reader cannot drop its own sidecar (the supervisor drops it on its own thread).
            if reader.thread().id() != thread::current().id() {
                let _ = reader.join();
            }
        }
    }
}
