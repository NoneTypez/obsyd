//! Plugins in the core (PL02, ADR 0082): the install of a version through the sidecar's package check, the runner
//! that carries out a plugin's run target by target, and `plugin_step` — the sidecar's report of a step. The files
//! are the sidecar's (it reads, hashes and writes them); the core keeps the row, pins a run to its version, moves the
//! targets and decides when an old version may go. Window commands come with PL04.

mod app;
mod install;
mod pins;
mod runner;
mod step;
mod target;

use std::time::Duration;

use serde_json::Value;

use crate::sidecar::SidecarError;

pub use app::plugin_step_handler;
pub use install::{
    InstallRequest, InstallResult, PackageProblem, PluginError, install_plugin_with,
};
pub use pins::{Held, PluginPins};
pub use runner::{PluginRunner, RUN_STEP, run_plugin_with};
pub use step::{PluginStepHandler, STEP_METHOD, plugin_step_with};
pub use target::target_of;

/// One request to the sidecar (`Supervisor::call` in the application, `Sidecar::call` in tests).
pub type SidecarCall<'a> =
    &'a (dyn Fn(&str, Value, Duration) -> Result<Value, SidecarError> + Sync);

/// How long the sidecar may take to check and write a package of up to 20 MiB.
pub const INSTALL_TIMEOUT: Duration = Duration::from_secs(60);
/// A removal or an abort.
pub const SHORT_TIMEOUT: Duration = Duration::from_secs(10);
