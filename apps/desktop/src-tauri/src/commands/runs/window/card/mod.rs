//! The run card (RN04, ADR 0089): the detail of a run of a project, its live log by pages, stop, «Retry failed»
//! inside a run that goes on, the follow-ups under a new permit and the runs that go on, read from memory.

mod actions;
mod detail;
mod lines;

#[cfg(test)]
pub use actions::FollowUpWhich;
pub use actions::{FollowUp, GoingRunRow, follow_up_with, going_with, retry_with, stop_with};
#[cfg(test)]
pub use detail::ItemState;
pub use detail::{RunDetail, detail_with};
pub use lines::{LogLevel, LogVar, RunLogPage, RunLogRequest, log_with};
pub(crate) use lines::{level_of, split_line};
