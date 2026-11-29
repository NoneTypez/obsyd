//! The sidecar of the running application (ADR 0028, 0029). A supervisor starts it in the background after the
//! window, restarts it after a crash, signs exchange requests with the vault of the application and transactions
//! inside a run (RN01a), and ends it when
//! the application exits. Locking the vault does not stop it (ADR 0006, Q26): signing then answers `Locked`.
//! Without an installed sidecar the application works on without it.

use std::path::Path;
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;

use tauri::{AppHandle, Manager};

use super::exchanges::DbAccounts;
use super::vault::{VaultHandle, emit_events};
use crate::runs::{BookGate, RunBook};
use crate::sidecar::{RestartPolicy, SidecarCommand, SidecarError, Supervisor, SystemTiming};
use crate::signer::exchange::{
    RunCall, SignError, SigningHandler, SigningPolicy, sign_in_run, sign_request,
};
use crate::vault::{Clock, SystemClock, VaultState};

/// The managed state: the supervisor of the one sidecar of the application. Shared, so that a long call does not
/// hold the slot.
#[derive(Default)]
pub struct SidecarSlot(Mutex<Option<Arc<Supervisor>>>);

impl SidecarSlot {
    /// The supervisor, once the background start has installed it.
    pub fn current(&self) -> Option<Arc<Supervisor>> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    /// Ends the sidecar for good (on exit of the application).
    pub fn stop(&self) {
        let supervisor = self.0.lock().unwrap_or_else(PoisonError::into_inner).take();
        drop(supervisor);
    }
}

/// The installed sidecar: `obsyd-node` next to this executable and the script in the resources.
pub fn installed_sidecar(resource_dir: &Path) -> Result<SidecarCommand, SidecarError> {
    let exe = std::env::current_exe().map_err(|_| SidecarError::Missing)?;
    let exe_dir = exe.parent().ok_or(SidecarError::Missing)?;
    SidecarCommand::bundled(exe_dir, resource_dir)
}

/// Signs with the vault of the application for the accounts of its database, under the production policy (E01, Q34):
/// the exchanges' own hosts, a request of now, reads; an order only inside a run of this process that permits it
/// (E07, ADR 0064).
fn signing_handler(app: AppHandle) -> SigningHandler {
    SigningHandler::new(move |account, exchange, run, request| {
        let vault = app.state::<VaultHandle>();
        let (result, events) = vault.call(|vault| {
            // A locked vault has its database closed: it answers `Locked`, not "no such account".
            if vault.status()? != VaultState::Unlocked {
                return Ok(Err(SignError::Locked));
            }
            let database = vault.store_mut().database();
            let accounts = DbAccounts::new(database.clone());
            let policy = SigningPolicy::production();
            let now = SystemClock.now_ms();
            Ok(match run {
                None => sign_request(&accounts, vault, &policy, now, account, exchange, request),
                Some(run) => {
                    let book = app.state::<RunBook>();
                    let gate = BookGate {
                        book: &book,
                        database: &database,
                    };
                    let call = RunCall { run, gate: &gate };
                    let target = (account, exchange);
                    sign_in_run(&accounts, vault, &policy, now, target, request, &call)
                }
            })
        });
        emit_events(&app, events);
        result.unwrap_or(Err(SignError::SigningFailed))
    })
}

/// The reads of own exchange adapters (E09): signed only for a call this process started.
fn adapter_sign_handler(app: AppHandle) -> super::exchanges::AdapterSignHandler {
    super::exchanges::AdapterSignHandler::new(move |params| {
        let calls = app.state::<super::exchanges::AdapterCalls>();
        let vault = app.state::<VaultHandle>();
        let now = SystemClock.now_ms();
        let (result, events) = super::exchanges::adapter_sign_with(&vault, &calls, params, now);
        emit_events(&app, events);
        result
    })
}

/// Starts the supervisor on a background thread so that the window does not wait for Node.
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
            let handler = Arc::new(
                super::runs::CoreRequests::new(
                    signing_handler(app.clone()),
                    super::runs::run_signing_handler(app.clone()),
                    super::plugins::plugin_step_handler(app.clone()),
                    super::plugins::plugin_call_handler(app.clone()),
                    super::runs::trial_estimate_handler(app.clone()),
                )
                .with_adapters(adapter_sign_handler(app.clone())),
            );
            let timing = Arc::new(SystemTiming);
            let started = Supervisor::start(command, handler, RestartPolicy::default(), timing);
            if let Ok(supervisor) = started {
                let slot = app.state::<SidecarSlot>();
                *slot.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(Arc::new(supervisor));
                // The sources can be asked now (X02).
                super::net::wake_net_monitor(&app);
            }
        });
    drop(started);
}
