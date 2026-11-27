//! The status of a run as the window names it (`rn.status.*`), shared by the runs list (RN02) and the plugin card
//! (PL05); `interrupted` reads «Failed» in the window (ADR 0086).

use serde::Serialize;
use specta::Type;

use crate::db::RunStatus;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum RunState {
    Running,
    Paused,
    Stopped,
    Limit,
    Done,
    DoneErrors,
    Failed,
    Interrupted,
}

impl From<RunStatus> for RunState {
    fn from(status: RunStatus) -> Self {
        match status {
            RunStatus::Running => Self::Running,
            RunStatus::Paused => Self::Paused,
            RunStatus::Stopped => Self::Stopped,
            RunStatus::Limit => Self::Limit,
            RunStatus::Done => Self::Done,
            RunStatus::DoneErrors => Self::DoneErrors,
            RunStatus::Failed => Self::Failed,
            RunStatus::Interrupted => Self::Interrupted,
        }
    }
}

/// The signatures a run gave against its limit of actions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub struct RunActions {
    pub done: u32,
    pub total: Option<u32>,
}
