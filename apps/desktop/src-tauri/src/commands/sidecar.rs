//! The sidecar of the running application (T00f spike, ADR 0028; X01 adds the lifecycle and events). It starts in
//! the background after the window, answers `ping`, signs exchange requests with the vault of the application and
//! is killed when the application exits. Without an installed sidecar the application works on without it.

use std::path::Path;
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;

use tauri::{AppHandle, Manager};

use super::vault::{VaultHandle, emit_events};
use crate::sidecar::{Sidecar, SidecarCommand, SidecarError};
use crate::signer::exchange::{NoAccounts, SignError, SigningHandler, sign_request};

/// The managed state: the one sidecar of the application, once it answered `ping`.
#[derive(Default)]
pub struct SidecarSlot(Mutex<Option<Sidecar>>);

impl SidecarSlot {
    /// Kills the sidecar (on exit of the application).
    pub fn stop(&self) {
        let sidecar = self.0.lock().unwrap_or_else(PoisonError::into_inner).take();
        drop(sidecar);
    }
}

/// The installed sidecar: `obsyd-node` next to this executable and the script in the resources.
pub fn installed_sidecar(resource_dir: &Path) -> Result<SidecarCommand, SidecarError> {
    let exe = std::env::current_exe().map_err(|_| SidecarError::Missing)?;
    let exe_dir = exe.parent().ok_or(SidecarError::Missing)?;
    SidecarCommand::bundled(exe_dir, resource_dir)
}

/// Signs with the vault of the application. Exchange accounts are not stored before E01: every account is unknown.
fn signing_handler(app: AppHandle) -> SigningHandler {
    SigningHandler::new(move |account, exchange, request| {
        let vault = app.state::<VaultHandle>();
        let (result, events) =
            vault.call(|vault| Ok(sign_request(&NoAccounts, vault, account, exchange, request)));
        emit_events(&app, events);
        result.unwrap_or(Err(SignError::SigningFailed))
    })
}

/// Starts the sidecar on a background thread so that the window does not wait for Node.
pub fn spawn_sidecar(app: AppHandle) {
    let started = thread::Builder::new()
        .name("obsyd-sidecar-start".to_owned())
        .spawn(move || {
            let Ok(resource_dir) = app.path().resource_dir() else {
                return;
            };
            let Ok(command) = installed_sidecar(&resource_dir) else {
                return;
            };
            let handler = Arc::new(signing_handler(app.clone()));
            let Ok(sidecar) = Sidecar::start(command, handler) else {
                return;
            };
            if sidecar.ping().is_ok() {
                let slot = app.state::<SidecarSlot>();
                *slot.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(sidecar);
            }
        });
    drop(started);
}
