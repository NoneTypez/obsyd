//! Runs in the application (RN01a, ADR 0051): the book of this process, the prices it values fees with, the
//! sidecar's `sign_request`, the watch that stops runs whose time is up. No command yet: the window comes with
//! the RN tasks.

mod app;
mod pricing;
mod router;

pub use app::{recover_runs, run_signing_handler, spawn_run_watch};
pub use pricing::CachedPricing;
pub use router::CoreRequests;

#[cfg(test)]
mod tests;
