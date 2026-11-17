//! The lifecycle of the sidecar (X01, ADR 0029). The supervisor owns the current process, starts it again after
//! a crash with the back-off of `RestartPolicy`, gives up after five quick crashes, and ends it on `stop` or drop.
//! Calls clone the current process under the lock and wait without it, so a restart never waits for a call.

use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde_json::Value;

use super::policy::{AfterExit, RestartPolicy};
use super::stderr::StderrLog;
use super::{Handler, Pong, Sidecar, SidecarCommand, SidecarError, SidecarOptions};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SidecarState {
    Starting,
    Running,
    Restarting {
        attempt: u32,
    },
    Stopped,
    /// Gave up after quick crashes; stays down.
    Failed,
}

/// The clock and the pause of the supervisor; tests record pauses instead of waiting.
pub trait Timing: Send + Sync {
    fn now(&self) -> Instant;
    fn pause(&self, duration: Duration);
}

pub struct SystemTiming;

impl Timing for SystemTiming {
    fn now(&self) -> Instant {
        Instant::now()
    }

    fn pause(&self, duration: Duration) {
        thread::sleep(duration);
    }
}

enum Event {
    Exited(u64),
    Stop,
}

struct Inner {
    state: SidecarState,
    sidecar: Option<Arc<Sidecar>>,
    generation: u64,
    attempts: u32,
    started: Instant,
}

struct Shared {
    command: SidecarCommand,
    handler: Arc<dyn Handler>,
    policy: RestartPolicy,
    timing: Arc<dyn Timing>,
    log: Arc<StderrLog>,
    events: Mutex<Sender<Event>>,
    inner: Mutex<Inner>,
    changed: Condvar,
}

impl Shared {
    fn inner(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn set_state(&self, state: SidecarState) {
        self.inner().state = state;
        self.changed.notify_all();
    }

    /// Starts a process of the next generation; its exit is reported to the supervisor thread.
    fn spawn(&self, generation: u64) -> Result<Sidecar, SidecarError> {
        let events = self
            .events
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone();
        let options = SidecarOptions {
            tap: None,
            log: Some(Arc::clone(&self.log)),
            on_exit: Some(Box::new(move || {
                let _ = events.send(Event::Exited(generation));
            })),
        };
        Sidecar::start_with(self.command.clone(), Arc::clone(&self.handler), options)
    }

    /// Installs a new process (or marks the failure) unless the supervisor was stopped meanwhile.
    fn install(&self, generation: u64, sidecar: Result<Sidecar, SidecarError>) {
        let mut inner = self.inner();
        if inner.state == SidecarState::Stopped {
            return;
        }
        inner.generation = generation;
        inner.started = self.timing.now();
        match sidecar {
            Ok(sidecar) => {
                inner.sidecar = Some(Arc::new(sidecar));
                inner.state = SidecarState::Running;
            }
            Err(_) => inner.state = SidecarState::Failed,
        }
        drop(inner);
        self.changed.notify_all();
    }

    /// The process of `generation` exited: wait as the policy says, then start the next one.
    fn on_exit(&self, generation: u64) {
        let (attempts, ran_for) = {
            let mut inner = self.inner();
            if inner.generation != generation || inner.state != SidecarState::Running {
                return;
            }
            inner.sidecar = None;
            (
                inner.attempts,
                self.timing.now().duration_since(inner.started),
            )
        };
        match self.policy.after_exit(attempts, ran_for) {
            AfterExit::GiveUp => self.set_state(SidecarState::Failed),
            AfterExit::Restart { delay, attempt } => {
                self.inner().attempts = attempt;
                self.set_state(SidecarState::Restarting { attempt });
                self.timing.pause(delay);
                self.install(generation + 1, self.spawn(generation + 1));
            }
        }
    }
}

/// Runs on its own thread: handles exits of the processes until `stop`.
fn watch(shared: &Shared, events: &mpsc::Receiver<Event>) {
    while let Ok(Event::Exited(generation)) = events.recv() {
        shared.on_exit(generation);
    }
}

pub struct Supervisor {
    shared: Arc<Shared>,
    watcher: Option<JoinHandle<()>>,
}

impl Supervisor {
    /// Starts the first process; fails if it cannot be spawned.
    pub fn start(
        command: SidecarCommand,
        handler: Arc<dyn Handler>,
        policy: RestartPolicy,
        timing: Arc<dyn Timing>,
    ) -> Result<Self, SidecarError> {
        let (sender, receiver) = mpsc::channel();
        let shared = Arc::new(Shared {
            command,
            handler,
            policy,
            log: Arc::default(),
            events: Mutex::new(sender),
            inner: Mutex::new(Inner {
                state: SidecarState::Starting,
                sidecar: None,
                generation: 0,
                attempts: 0,
                started: timing.now(),
            }),
            timing,
            changed: Condvar::new(),
        });
        let first = shared.spawn(0)?;
        shared.install(0, Ok(first));
        let watcher_shared = Arc::clone(&shared);
        let watcher = thread::Builder::new()
            .name("obsyd-sidecar-supervisor".to_owned())
            .spawn(move || watch(&watcher_shared, &receiver))
            .map_err(|_| SidecarError::Spawn)?;
        Ok(Self {
            shared,
            watcher: Some(watcher),
        })
    }

    pub fn state(&self) -> SidecarState {
        self.shared.inner().state
    }

    pub fn pid(&self) -> Option<u32> {
        self.current().map(|sidecar| sidecar.pid())
    }

    pub fn stderr_tail(&self) -> Vec<String> {
        self.shared.log.tail()
    }

    fn current(&self) -> Option<Arc<Sidecar>> {
        let inner = self.shared.inner();
        (inner.state == SidecarState::Running)
            .then(|| inner.sidecar.clone())
            .flatten()
    }

    /// A call to the current process; `NotRunning` at once while it is down.
    pub fn call(
        &self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, SidecarError> {
        let sidecar = self.current().ok_or(SidecarError::NotRunning)?;
        sidecar.call(method, params, timeout)
    }

    pub fn ping(&self) -> Result<Pong, SidecarError> {
        self.current().ok_or(SidecarError::NotRunning)?.ping()
    }

    /// Waits until `done(state, pid)` holds or `timeout` passes; true if it held.
    pub fn wait_for(
        &self,
        timeout: Duration,
        mut done: impl FnMut(SidecarState, Option<u32>) -> bool,
    ) -> bool {
        let deadline = Instant::now() + timeout;
        let mut inner = self.shared.inner();
        loop {
            let pid = inner.sidecar.as_ref().map(|sidecar| sidecar.pid());
            if done(inner.state, pid) {
                return true;
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return false;
            }
            let wait = left.min(Duration::from_millis(50));
            inner = match self.shared.changed.wait_timeout(inner, wait) {
                Ok((guard, _)) => guard,
                Err(poisoned) => poisoned.into_inner().0,
            };
        }
    }

    /// Ends the process for good: nothing restarts it.
    pub fn stop(&self) {
        let sidecar = {
            let mut inner = self.shared.inner();
            inner.state = SidecarState::Stopped;
            inner.sidecar.take()
        };
        self.shared.changed.notify_all();
        drop(sidecar);
        let events = self
            .shared
            .events
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let _ = events.send(Event::Stop);
    }
}

impl Drop for Supervisor {
    fn drop(&mut self) {
        self.stop();
        if let Some(watcher) = self.watcher.take() {
            let _ = watcher.join();
        }
    }
}
