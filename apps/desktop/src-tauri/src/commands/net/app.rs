//! The monitor in the application (X02, ADR 0037): a background thread asks the sources at start, every minute,
//! on «Retry», after an unlock and once the sidecar runs; the window reads the state and hears every change.

use std::thread;
use std::time::Duration;

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_specta::Event;

use super::{NetMonitor, NetStatus, iso_utc, resolve_sources};
use crate::commands::vault::emit_events;
use crate::commands::{NODE_CALL_TIMEOUT, SidecarNode, SidecarSlot, VaultHandle};
use crate::db::Database;
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock, VaultState};

/// How often the sources are asked when nothing else wakes the monitor.
pub const ROUND_PERIOD: Duration = Duration::from_secs(60);

/// The state of the sources changed. Names and times only.
#[derive(Debug, Clone, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct NetStatusChanged {
    pub status: NetStatus,
}

/// The database while the vault is open: own RPC and own networks live there.
fn open_database(app: &AppHandle) -> Option<Database> {
    let (database, events) = app.state::<VaultHandle>().call(|vault| {
        Ok(matches!(vault.status()?, VaultState::Unlocked).then(|| vault.store_mut().database()))
    });
    emit_events(app, events);
    database.ok().flatten()
}

fn round(app: &AppHandle) {
    let sources = resolve_sources(open_database(app).as_ref());
    let supervisor = app.state::<SidecarSlot>().current();
    let node = SidecarNode(|method: &str, params| match &supervisor {
        Some(supervisor) => supervisor.call(method, params, NODE_CALL_TIMEOUT),
        None => Err(SidecarError::NotRunning),
    });
    let now = iso_utc(SystemClock.now_ms());
    if let Some(status) = app.state::<NetMonitor>().run_round(&sources, &node, &now) {
        let _ = NetStatusChanged { status }.emit(app);
    }
}

/// Starts the monitor thread; it ends when the monitor is stopped (on exit of the application).
pub fn spawn_net_monitor(app: AppHandle) {
    let started = thread::Builder::new()
        .name("obsyd-net-monitor".to_owned())
        .spawn(move || {
            loop {
                round(&app);
                if !app.state::<NetMonitor>().wait(ROUND_PERIOD) {
                    break;
                }
            }
        });
    drop(started);
}

/// Asks for a round now, when the application runs a monitor.
pub fn wake_net_monitor(app: &AppHandle) {
    if let Some(monitor) = app.try_state::<NetMonitor>() {
        monitor.check_now();
    }
}

#[tauri::command]
#[specta::specta]
pub fn net_status(monitor: State<'_, NetMonitor>) -> NetStatus {
    monitor.status()
}

/// «Retry»: asks every source again; the answer comes as `NetStatusChanged`.
#[tauri::command]
#[specta::specta]
pub fn check_sources(monitor: State<'_, NetMonitor>) {
    monitor.check_now();
}
