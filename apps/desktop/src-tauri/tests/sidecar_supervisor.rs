//! X01 (ADR 0029): the supervisor restarts a crashed sidecar with a back-off, gives up after five quick
//! crashes, and stops for good on `stop`. The pauses are recorded instead of waited.

mod common;

use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use common::node::{dev_sidecar, inline, kill_from_outside, process_alive};
use obsyd_core::sidecar::{
    NoHandler, RestartPolicy, SidecarError, SidecarState, Supervisor, Timing,
};
use serde_json::json;

/// Real time, but pauses are recorded and skipped.
#[derive(Default)]
struct Instant0(Mutex<Vec<Duration>>);

impl Timing for Instant0 {
    fn now(&self) -> Instant {
        Instant::now()
    }

    fn pause(&self, duration: Duration) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(duration);
    }
}

fn supervise(command: obsyd_core::sidecar::SidecarCommand) -> (Supervisor, Arc<Instant0>) {
    let timing = Arc::new(Instant0::default());
    let supervisor = Supervisor::start(
        command,
        Arc::new(NoHandler),
        RestartPolicy::default(),
        Arc::clone(&timing) as Arc<dyn Timing>,
    )
    .expect("the supervisor starts");
    (supervisor, timing)
}

const WAIT: Duration = Duration::from_secs(15);

#[test]
fn a_killed_sidecar_is_restarted_after_the_first_delay() {
    let (supervisor, timing) = supervise(dev_sidecar());
    assert_eq!(supervisor.state(), SidecarState::Running);
    supervisor.ping().expect("pong");
    let first = supervisor.pid().expect("pid");
    kill_from_outside(first);
    assert!(
        supervisor.wait_for(WAIT, |state, pid| state == SidecarState::Running
            && pid.is_some_and(|pid| pid != first))
    );
    assert_eq!(supervisor.ping().expect("pong after restart").protocol, 1);
    assert_eq!(
        *timing.0.lock().unwrap_or_else(PoisonError::into_inner),
        vec![Duration::from_millis(500)]
    );
}

#[test]
fn after_five_quick_crashes_it_stays_down_and_calls_fail_at_once() {
    let (supervisor, timing) = supervise(inline("process.exit(3)"));
    assert!(supervisor.wait_for(WAIT, |state, _| state == SidecarState::Failed));
    assert_eq!(
        timing
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .len(),
        5
    );
    assert_eq!(
        supervisor.call("ping", json!({}), WAIT),
        Err(SidecarError::NotRunning)
    );
}

#[test]
fn stop_ends_the_process_and_nothing_restarts_it() {
    let (supervisor, timing) = supervise(dev_sidecar());
    supervisor.ping().expect("pong");
    let pid = supervisor.pid().expect("pid");
    supervisor.stop();
    assert_eq!(supervisor.state(), SidecarState::Stopped);
    assert!(supervisor.wait_for(WAIT, |_, _| !process_alive(pid)));
    assert_eq!(
        supervisor.call("ping", json!({}), WAIT),
        Err(SidecarError::NotRunning)
    );
    std::thread::sleep(Duration::from_millis(500));
    assert_eq!(supervisor.state(), SidecarState::Stopped);
    assert!(
        timing
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .is_empty()
    );
}

#[test]
fn dropping_the_supervisor_ends_the_process() {
    let (supervisor, _) = supervise(dev_sidecar());
    supervisor.ping().expect("pong");
    let pid = supervisor.pid().expect("pid");
    drop(supervisor);
    let deadline = Instant::now() + WAIT;
    while process_alive(pid) && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(50));
    }
    assert!(!process_alive(pid));
}
