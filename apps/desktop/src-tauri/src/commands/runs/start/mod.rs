//! A new run from the window (RN03, ADR 0087): the plan of a run's targets with the skipped ones and why, the
//! start under a permit — the plugin's current version pinned, all three limits, the contracts of its manifest as
//! the allow list, confirmed by the typed number of targets (ADR 0020) — and the draft of «New run like this».

mod commands;
mod like;
mod options;
mod permit;
mod plan;
mod types;

pub use commands::{new_run_options, plan_run, run_like, start_run};
pub use like::like_with;
pub use options::options_with;
pub use permit::start_with;
pub use plan::plan_with;
pub use types::{
    PlannedTarget, RunDraft, RunGroupOption, RunLimitsInput, RunOptions, RunPlan, RunPluginOption,
    RunProjectOption, RunRequest, SkippedTarget, StartRun, StartRunError, TargetSkip, TargetsOn,
};

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_options;
