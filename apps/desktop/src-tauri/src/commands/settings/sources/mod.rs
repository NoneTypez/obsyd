//! The own sources of the networks (S02, ADR 0097): which RPC a network is read from, the API key of its service, a
//! check before anything is stored, and the key shown again only after the password. The key is a class 3 secret:
//! the vault keeps it, `SourceKeys` holds it while the vault is open, the sidecar gets it in the address it asks. The
//! window sees the address without the key, the name of the service and whether a key is kept.

pub(crate) mod details;
mod flow;
mod rows;

use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager, State};

pub use details::{SourceDetails, details_of, usage_of};
pub use flow::{CheckedSource, check_current_with, check_with, load_keys, reveal_with, save_with};
pub use rows::list_with;

use crate::commands::net::{
    NetMonitor, SOURCE_KEYS, Source, resolve_sources, source_answers, wake_net_monitor,
};
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, RevealedKey, SidecarNode, SidecarSlot, VaultHandle};
use crate::sidecar::SidecarError;
use crate::vault::{VaultError, VaultEvent};

/// The public source of the network (or the address an own network was added with), or an own RPC.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SourceMode {
    Default,
    Custom,
}

/// A source to check. `apiKey`: `null` keeps the stored key, `""` drops it, any other text is the new key.
#[derive(Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SourceDraft {
    pub network: String,
    pub mode: SourceMode,
    pub rpc_url: Option<String>,
    pub api_key: Option<String>,
}

impl std::fmt::Debug for SourceDraft {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SourceDraft")
            .field("network", &self.network)
            .field("mode", &self.mode)
            .field("api_key", &"<redacted>")
            .finish_non_exhaustive()
    }
}

/// One network on the settings screen: never the key, only whether one is kept.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NetworkSourceRow {
    /// `evm:<chain id>`, `bitcoin`, `solana`, `cosmos`, `ton` or `sui`.
    pub network: String,
    pub name: String,
    /// The chain id of an own EVM network (W06); `null` for a network the core knows.
    #[specta(type = Option<u32>)]
    pub own_chain_id: Option<u64>,
    pub mode: SourceMode,
    /// The address as stored, without its key; `null` on the public source.
    pub rpc_url: Option<String>,
    /// The RPC service of the address (Alchemy, Helius…), when the core knows it.
    pub service: Option<String>,
    pub key_set: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SourceCheck {
    pub reply_ms: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum SourceError {
    Locked,
    UnknownNetwork,
    /// Not an `http(s)://` address with a host, or a space in it.
    BadUrl,
    /// A key for an address of an unknown service without `{key}` in it.
    KeyNoPlace,
    /// A key with a character that would change the address, or longer than 256.
    KeyInvalid,
    /// `{key}` in the address and no key; or «Show key» of a network without one.
    NoKey,
    /// «Save» without a source that passed its check.
    NothingChecked,
    /// The source did not answer as its network must within 10 s.
    NoAnswer,
    WrongPassword,
    Storage,
}

impl From<VaultError> for SourceError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked | VaultError::NotInitialized => Self::Locked,
            VaultError::WrongPassword => Self::WrongPassword,
            _ => Self::Storage,
        }
    }
}

type Outcome<T> = (Result<T, SourceError>, Vec<VaultEvent>);

/// How long a check waits for the sidecar: the window says «no reply within 10 seconds».
const CHECK_CALL_TIMEOUT: Duration = Duration::from_secs(10);

fn run<T>(
    app: &AppHandle,
    vault: &VaultHandle,
    flow: impl FnOnce(&mut AppVault) -> Result<T, SourceError>,
) -> Result<T, SourceError> {
    let (outer, events) = vault.call(|v| Ok(flow(v)));
    emit_events(app, events);
    outer.map_err(SourceError::from).and_then(|inner| inner)
}

/// Every network the core reads, in the order of the indicator, with its source.
#[tauri::command]
#[specta::specta]
pub async fn list_network_sources(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Vec<NetworkSourceRow>, SourceError> {
    run(&app, &vault, list_with)
}

/// «Check and save»: asks the source as the monitor would; one that answers is kept for «Save».
#[tauri::command]
#[specta::specta]
pub async fn check_network_source(
    app: AppHandle,
    draft: SourceDraft,
) -> Result<SourceCheck, SourceError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let node = SidecarNode(|method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, CHECK_CALL_TIMEOUT),
            None => Err(SidecarError::NotRunning),
        });
        let ask = |source: &Source| source_answers(&node, source);
        let (result, events) = check_with(
            &app.state::<VaultHandle>(),
            &ask,
            &app.state::<CheckedSource>(),
            &SOURCE_KEYS,
            draft,
        );
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(SourceError::Storage))
}

fn sidecar_call(
    app: &AppHandle,
    method: &str,
    params: serde_json::Value,
) -> Result<serde_json::Value, SidecarError> {
    match app.state::<SidecarSlot>().current() {
        Some(supervisor) => supervisor.call(method, params, CHECK_CALL_TIMEOUT),
        None => Err(SidecarError::NotRunning),
    }
}

/// «Check» of a network's row: asks its source as it is now; the monitor asks every source again afterwards.
#[tauri::command]
#[specta::specta]
pub async fn check_source(app: AppHandle, network: String) -> Result<SourceCheck, SourceError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let node = SidecarNode(|method: &str, params| sidecar_call(&app, method, params));
        let ask = |source: &Source| source_answers(&node, source);
        let (result, events) =
            check_current_with(&app.state::<VaultHandle>(), &ask, &SOURCE_KEYS, &network);
        emit_events(&app, events);
        wake_net_monitor(&app);
        result
    });
    task.await.unwrap_or(Err(SourceError::Storage))
}

/// The data sources tab: the indicator's sources with replies, last answers and the gate's counts of the minute.
#[tauri::command]
#[specta::specta]
pub async fn source_details(app: AppHandle) -> Result<SourceDetails, SourceError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let (database, events) = app
            .state::<VaultHandle>()
            .call(|v| Ok(rows::open_database(v).ok()));
        emit_events(&app, events);
        let sources = resolve_sources(database.ok().flatten().as_ref());
        let usage = sidecar_call(&app, "net.usage", serde_json::json!({}))
            .map(|answer| usage_of(&answer))
            .unwrap_or_default();
        let monitor = app.state::<NetMonitor>();
        details_of(
            &monitor.status(),
            &sources,
            &|name| monitor.reply_ms(name),
            &|name| monitor.key_refused(name),
            &usage,
        )
    });
    task.await.map_err(|_| SourceError::Storage)
}

/// «Save»: stores the checked source and its key; the monitor asks it at once.
#[tauri::command]
#[specta::specta]
pub async fn save_checked_source(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    slot: State<'_, CheckedSource>,
) -> Result<(), SourceError> {
    run(&app, &vault, |v| save_with(v, &slot, &SOURCE_KEYS))?;
    wake_net_monitor(&app);
    Ok(())
}

/// «Cancel» or a changed field: the checked source and its key are dropped.
#[tauri::command]
#[specta::specta]
pub async fn forget_checked_source(slot: State<'_, CheckedSource>) -> Result<(), SourceError> {
    slot.clear();
    Ok(())
}

/// The API key of a network's source, after the password; it hides again after 20 s.
#[tauri::command]
#[specta::specta]
pub async fn reveal_source_key(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    network: String,
    password: String,
) -> Result<RevealedKey, SourceError> {
    run(&app, &vault, |v| reveal_with(v, &network, password))
}

/// On unlock: the keys of the own sources go into memory (the vault is free again when this runs).
pub fn load_source_keys(app: &AppHandle) {
    let (_, events) = app
        .state::<VaultHandle>()
        .call(|v| Ok(load_keys(v, &SOURCE_KEYS)));
    drop(events);
}

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_details;
#[cfg(test)]
mod tests_save;
