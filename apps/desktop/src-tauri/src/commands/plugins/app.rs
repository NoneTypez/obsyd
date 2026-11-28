//! Plugins in the running application (PL02): `plugin_step` from the sidecar reaches the run book of this process.
//! The runner and the install are wired to window commands with PL04 and RN03.

use tauri::{AppHandle, Manager};

use super::{PluginPins, PluginStepHandler, plugin_step_with};
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;
use crate::runs::{RunBook, TrialBook};
use crate::vault::{Clock, SystemClock};

pub fn plugin_step_handler(app: AppHandle) -> PluginStepHandler {
    PluginStepHandler::new(move |params| {
        let (database, events) = app
            .state::<VaultHandle>()
            .call(|vault| Ok(vault.store_mut().database()));
        emit_events(&app, events);
        let database = database.unwrap_or_default();
        let (book, pins) = (app.state::<RunBook>(), app.state::<PluginPins>());
        plugin_step_with((&book, &pins), &database, params, SystemClock.now_ms())
    })
}

/// The calls of plugins the core serves (PL07), with the vault, the run book and the pins of this process.
pub fn plugin_call_handler(app: AppHandle) -> super::ctx::PluginCallHandler {
    super::ctx::PluginCallHandler::new(move |method, params| {
        let (vault, book, pins) = (
            app.state::<VaultHandle>(),
            app.state::<RunBook>(),
            app.state::<PluginPins>(),
        );
        let trials = app.state::<TrialBook>();
        let scope = super::ctx::CallScope {
            vault: &vault,
            book: &book,
            trials: &trials,
            pins: &pins,
            now_ms: SystemClock.now_ms(),
            exchange_url: None,
        };
        super::ctx::plugin_call_with(&scope, method, params)
    })
}
