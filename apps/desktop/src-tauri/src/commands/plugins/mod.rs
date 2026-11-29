//! Plugins in the core (PL02, ADR 0082): the install of a version through the sidecar's package check, the runner
//! that carries out a plugin's run target by target, and `plugin_step` — the sidecar's report of a step. The files
//! are the sidecar's (it reads, hashes and writes them); the core keeps the row, pins a run to its version, moves the
//! targets and decides when an old version may go. Window commands: `window` (PL04).

mod app;
pub mod ctx;
mod install;
mod pins;
mod runner;
mod step;
mod target;
mod trial_runner;
mod window;

use std::time::Duration;

use serde_json::Value;

use crate::sidecar::SidecarError;

pub use app::{plugin_call_handler, plugin_step_handler};
pub use install::{
    InstallRequest, InstallResult, ManifestRule, PackageProblem, PluginError, ProblemCode,
    install_plugin_with,
};
pub use pins::{Held, PluginPins};
pub use runner::{PluginRunner, RUN_STEP, run_plugin_with, version_steps};
pub use step::{PluginStepHandler, STEP_METHOD, plugin_step_with};
pub use target::target_of;
pub use trial_runner::{TRIAL_TARGET_MS, TrialPlugin, TrialRunner, run_trial_with};
pub use window::{
    BrowserRoot, CheckedPackage, PickedPlugin, PluginCheck, PluginFolderInfo, PluginInstalled,
    PluginKind, PluginRequest, PluginRoot, PluginRow, check_plugin_folder, check_with,
    delete_plugin, delete_with, forget_plugin_folder, install_plugin, install_with, list_plugins,
    list_with, pick_plugin_folder, pick_with, plugin_page, set_enabled_with, set_plugin_enabled,
};

/// One request to the sidecar (`Supervisor::call` in the application, `Sidecar::call` in tests).
pub type SidecarCall<'a> =
    &'a (dyn Fn(&str, Value, Duration) -> Result<Value, SidecarError> + Sync);

/// How long the sidecar may take to check and write a package of up to 20 MiB.
pub const INSTALL_TIMEOUT: Duration = Duration::from_secs(60);
/// A removal or an abort.
pub const SHORT_TIMEOUT: Duration = Duration::from_secs(10);
