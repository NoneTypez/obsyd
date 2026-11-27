//! Pause and resume from the window (RN02, ADR 0020, 0086): both go on under the permit the run already has, so
//! neither asks a confirmation or a password. Only a run of held keys of this process can pause (a plugin run).

use serde::Serialize;
use specta::Type;

use crate::db::Database;
use crate::runs::{RunBook, RunError};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum RunControlError {
    Locked,
    /// Not a run that goes on in this process.
    UnknownRun,
    /// The run has ended.
    Ended,
    /// The run is paused already.
    Paused,
    /// The run is not paused.
    NotPaused,
    /// The database could not be read.
    Storage,
}

/// What a refusal of the book means to the window. A resume refused for a run that is not paused says nothing
/// more, so the book is asked whether the run goes on or ended.
fn refusal(book: &RunBook, run: &str, error: RunError) -> RunControlError {
    match error {
        RunError::Locked => RunControlError::Locked,
        RunError::Stopped(_) | RunError::Finished => RunControlError::Ended,
        RunError::Paused => RunControlError::Paused,
        RunError::ItemState if book.is_active(run) => RunControlError::NotPaused,
        RunError::ItemState if book.has_ended(run) => RunControlError::Ended,
        _ => RunControlError::UnknownRun,
    }
}

/// Pauses (`pause`) or resumes a run.
pub fn control_with(
    book: &RunBook,
    database: &Database,
    run: &str,
    pause: bool,
    now_ms: u64,
) -> Result<(), RunControlError> {
    let done = if pause {
        book.pause(database, run, now_ms)
    } else {
        book.resume(database, run, now_ms)
    };
    done.map_err(|error| refusal(book, run, error))
}
