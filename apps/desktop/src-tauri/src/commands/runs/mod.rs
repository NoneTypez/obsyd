//! Runs in the application (RN01a, ADR 0051): the book of this process, the prices it values fees with, the
//! sidecar's `sign_request`, the watch that stops runs whose time is up. The window comes with
//! the RN tasks; the list, pause and resume are RN02 (`window`).

mod app;
mod pricing;
mod router;
mod start;
mod window;

pub use app::{recover_runs, run_signing_handler, spawn_run_watch, trial_estimate_handler};
pub use pricing::CachedPricing;
pub use router::CoreRequests;
pub use start::{
    DryOutcome, DryRunProgress, DryRunReport, DryTarget, cancel_dry_run, dry_report, dry_run,
    dry_run_report, open_trial_with,
};
pub use start::{
    PlannedTarget, RunDraft, RunGroupOption, RunLimitsInput, RunOptions, RunPlan, RunPluginOption,
    RunProjectOption, RunRequest, SkippedTarget, StartRun, StartRunError, TargetSkip, TargetsOn,
    like_with, new_run_options, options_with, plan_run, plan_with, run_like, start_run, start_with,
};
pub(crate) use window::{LogLevel, LogVar, database, level_of, split_line};
pub use window::{
    RunActions, RunControlError, RunRow, RunState, RunsChanged, list_runs, listen_runs, pause_run,
    resume_run,
};
pub use window::{
    RunLogged, follow_up_run, going_runs, retry_failed_items, run_detail, run_log, stop_run,
};

#[cfg(test)]
mod tests;
