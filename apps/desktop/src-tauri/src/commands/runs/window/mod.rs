//! The runs window (RN02, ADR 0086): the list of the runs of projects, pause and resume, and `RunsChanged` — the
//! id and the new status of a run, heard on every change so the list reads again and the shell shows a toast.

mod commands;
mod control;
mod list;
mod state;

pub use commands::{RunsChanged, list_runs, listen_runs, pause_run, resume_run};
pub use control::{RunControlError, control_with};
pub use list::{RunRow, list_with};
pub use state::{RunActions, RunState};

#[cfg(test)]
mod tests;
