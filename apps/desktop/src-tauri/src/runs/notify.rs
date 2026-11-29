//! The window hears every change of a run's status (RN02, ADR 0086): the book calls one listener, set by the
//! application, with the run's id and its new status — no name, address, amount or secret. A change is heard when
//! it happens, also while the vault is locked and the database write waits. The end of a run of a project is
//! heard apart with its names and counts from memory, for the system notification (RN05, ADR 0090).

use std::sync::Arc;

use super::RunBook;
use super::book::guard;
use super::journal::Change;
use crate::db::{ItemStatus, RunStatus};

pub(super) type Listener = Arc<dyn Fn(&str, RunStatus) + Send + Sync>;
pub(super) type LogListener = Arc<dyn Fn(&str) + Send + Sync>;
pub(super) type EndListener = Arc<dyn Fn(&RunEnd) + Send + Sync>;

/// How a run of a project ended: its status, the names of its project and plugin, how many targets it had and
/// how many failed. No target, address, amount or secret.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunEnd {
    pub run: String,
    pub status: RunStatus,
    pub project: String,
    pub plugin: Option<String>,
    pub targets: u32,
    pub failed: u32,
}

impl RunBook {
    /// Sets the one listener of status changes (a second call replaces the first).
    pub fn on_change(&self, listener: impl Fn(&str, RunStatus) + Send + Sync + 'static) {
        *guard(&self.listener) = Some(Arc::new(listener));
    }

    /// Sets the one listener of new log lines (RN04): it hears the run's id only, when a line is written or
    /// waits for the database.
    pub fn on_log(&self, listener: impl Fn(&str) + Send + Sync + 'static) {
        *guard(&self.log_listener) = Some(Arc::new(listener));
    }

    /// Sets the one listener of the ends of runs of projects (RN05): every status a run cannot leave.
    pub fn on_end(&self, listener: impl Fn(&RunEnd) + Send + Sync + 'static) {
        *guard(&self.end_listener) = Some(Arc::new(listener));
    }

    pub(super) fn ended_run(&self, run: &str, status: RunStatus) {
        if matches!(status, RunStatus::Running | RunStatus::Paused) {
            return;
        }
        let Some(listener) = guard(&self.end_listener).clone() else {
            return;
        };
        let Some(label) = guard(&self.labels).get(run).cloned() else {
            return;
        };
        let items = self.items_of(run);
        let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
        let failed = items
            .iter()
            .filter(|it| it.status == ItemStatus::Failed)
            .count();
        listener(&RunEnd {
            run: run.to_owned(),
            status,
            project: label.project,
            plugin: label.plugin,
            targets: count(items.len()),
            failed: count(failed),
        });
    }

    pub(super) fn logged(&self, run: &str) {
        let listener = guard(&self.log_listener).clone();
        if let Some(listener) = listener {
            listener(run);
        }
    }

    pub(super) fn changed(&self, run: &str, status: RunStatus) {
        let listener = guard(&self.listener).clone();
        if let Some(listener) = listener {
            listener(run, status);
        }
    }
}

/// The run whose log a change writes a line into.
pub(super) fn line_of(change: &Change) -> Option<&str> {
    match change {
        Change::Event { run, .. } | Change::Stop { run, .. } | Change::Finish { run, .. } => {
            Some(run)
        }
        _ => None,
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
