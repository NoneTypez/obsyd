//! Plugins in the running application (PL02): `plugin_step` from the sidecar reaches the run book of this process.
//! The runner and the install are wired to window commands with PL04 and RN03.

use tauri::{AppHandle, Manager};

use super::{PluginPins, PluginStepHandler, plugin_step_with};
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;
use crate::runs::RunBook;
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
