//! The window hears every change of a run's status (RN02, ADR 0086): the book calls one listener, set by the
//! application, with the run's id and its new status — no name, address, amount or secret. A change is heard when
//! it happens, also while the vault is locked and the database write waits.

use std::sync::Arc;

use super::RunBook;
use super::book::guard;
use super::journal::Change;
use crate::db::RunStatus;

pub(super) type Listener = Arc<dyn Fn(&str, RunStatus) + Send + Sync>;

impl RunBook {
    /// Sets the one listener of status changes (a second call replaces the first).
    pub fn on_change(&self, listener: impl Fn(&str, RunStatus) + Send + Sync + 'static) {
        *guard(&self.listener) = Some(Arc::new(listener));
    }

    pub(super) fn changed(&self, run: &str, status: RunStatus) {
        let listener = guard(&self.listener).clone();
        if let Some(listener) = listener {
            listener(run, status);
        }
    }
}

/// The run and its new status when a change sets one.
pub(super) fn status_of(change: &Change) -> Option<(String, RunStatus)> {
    match change {
        Change::Status { run, status } => Some((run.clone(), *status)),
        Change::Stop { run, stop } => Some((run.clone(), stop.status)),
        Change::Finish { run, end } => Some((run.clone(), end.status)),
        _ => None,
    }
}
