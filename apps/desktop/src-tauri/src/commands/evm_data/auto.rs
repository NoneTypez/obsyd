//! The automatic balance refresh (D02, ADR 0048): five minutes after the last refresh of any kind, while the vault
//! is open and the sidecar runs. A ticker thread looks every half minute; the refresh itself goes through the one
//! `RefreshGate`, so a manual one running makes the automatic one wait for the next tick.

use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::commands::SidecarSlot;
use crate::vault::{Clock, SystemClock};

pub const AUTO_REFRESH_PERIOD: Duration = Duration::from_secs(5 * 60);
/// How often the ticker looks whether a refresh is due (an unlock waits at most this long for the first one).
const TICK: Duration = Duration::from_secs(30);

#[derive(Debug, Default)]
struct State {
    /// When the last balance refresh ended, in milliseconds since 1970.
    last: Option<u64>,
    stopped: bool,
}

#[derive(Debug, Default)]
pub struct AutoRefresh {
    state: Mutex<State>,
    stop: Condvar,
}

impl AutoRefresh {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// A balance refresh (manual or automatic) ended at `now_ms`.
    pub fn ran(&self, now_ms: u64) {
        self.lock().last = Some(now_ms);
    }

    pub fn due(&self, now_ms: u64) -> bool {
        let period = u64::try_from(AUTO_REFRESH_PERIOD.as_millis()).unwrap_or(u64::MAX);
        self.lock()
            .last
            .is_none_or(|last| now_ms >= last.saturating_add(period))
    }

    /// Waits one tick; `false` once stopped (on exit of the application).
    pub fn wait(&self, tick: Duration) -> bool {
        let state = self.lock();
        let (state, _) = self
            .stop
            .wait_timeout_while(state, tick, |state| !state.stopped)
            .unwrap_or_else(PoisonError::into_inner);
        !state.stopped
    }

    pub fn stop(&self) {
        self.lock().stopped = true;
        self.stop.notify_all();
    }
}

/// Starts the ticker; each due tick refreshes the balances when the sidecar runs (a locked vault refuses quietly).
pub fn spawn_auto_refresh(app: AppHandle) {
    let started = thread::Builder::new()
        .name("obsyd-auto-refresh".to_owned())
        .spawn(move || {
            while app.state::<AutoRefresh>().wait(TICK) {
                let due = app.state::<AutoRefresh>().due(SystemClock.now_ms());
                if due && app.state::<SidecarSlot>().current().is_some() {
                    let _ = super::app::refresh_balances_now(&app);
                }
            }
        });
    drop(started);
}
