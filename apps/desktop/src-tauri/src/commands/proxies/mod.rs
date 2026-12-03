//! Proxies of profiles (P05, ADR 0072): one shared list; a new proxy is checked before it is stored, a stored one can
//! be checked again, a profile points at one or none. The check runs in the sidecar, which gets the password for that
//! one check (a class 2 secret, ADR 0011): a proxy checks a login and password itself, in clear. The window sends a
//! password once, into `check_new_proxy`, and never gets one back; the core keeps the checked proxy until it is saved
//! or forgotten.

mod checker;
mod edit;
mod flow;

pub use checker::{
    CHECK_TIMEOUT_MS, CheckOutcome, CheckTarget, CheckerError, PROXY_CHECK_URL, ProxyChecker,
    ProxySpec, SidecarChecker,
};
pub use edit::{
    ProxyEdit, ProxyForm, check_edited_with, delete_with, proxy_form_with, update_checked_with,
};
pub use flow::{
    CheckedProxy, assign_with, check_new_with, check_stored_with, list_with, save_checked_with,
};

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager, State};

use super::profiles::ProxyState;
use super::vault::emit_events;
use super::{SidecarSlot, VaultHandle};
use crate::sidecar::SidecarError;
use crate::vault::{VaultError, VaultEvent};

/// «New proxy»: what the person typed. `login` and `password` are `null` or empty for a proxy without one.
#[derive(Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProxyDraft {
    /// `socks5`, `http` or `https`.
    pub scheme: String,
    pub host: String,
    pub port: u32,
    pub login: Option<String>,
    pub password: Option<String>,
}

impl std::fmt::Debug for ProxyDraft {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ProxyDraft")
            .field("scheme", &self.scheme)
            .field("password", &"<redacted>")
            .finish_non_exhaustive()
    }
}

/// A proxy of the list: no login, no password; the last check and how many profiles use it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProxyRow {
    pub id: String,
    pub scheme: String,
    pub host: String,
    pub port: u16,
    /// `unchecked`, `ok` or `fail` (never `none`).
    pub state: ProxyState,
    pub reply_ms: Option<u32>,
    pub profiles: u32,
}

/// The answer of a check: it worked (with the time of the reply) or it did not, whatever the reason.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProxyCheckResult {
    pub ok: bool,
    pub reply_ms: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ProxyError {
    Locked,
    InvalidScheme,
    /// Empty, too long, or with a space, `/` or `@`.
    InvalidHost,
    /// Not 1–65535.
    InvalidPort,
    /// Longer than 255 bytes, or missing while a password is given.
    InvalidLogin,
    /// Longer than 255 bytes.
    InvalidPassword,
    /// «Save proxy» without a working check of the same proxy before it.
    NothingChecked,
    UnknownProxy,
    UnknownProfile,
    /// A profile of the proxy is in a run that goes on (S03): deleting the proxy would send it out without one.
    InActiveRun,
    /// The sidecar is not running (starting, restarting or given up).
    SidecarUnavailable,
    Storage,
}

impl From<VaultError> for ProxyError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            _ => Self::Storage,
        }
    }
}

type Outcome<T> = (Result<T, ProxyError>, Vec<VaultEvent>);

/// How long the core waits for the sidecar: the check itself gives up after 10 s.
const CHECK_CALL_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(15);

/// Runs a flow off the async workers (a check may take 10 s) with the sidecar of the application as the checker.
async fn with_checker<T: Send + 'static>(
    app: AppHandle,
    flow: impl FnOnce(&VaultHandle, &dyn ProxyChecker, &CheckedProxy) -> Outcome<T> + Send + 'static,
) -> Result<T, ProxyError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let checker = SidecarChecker(|method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, CHECK_CALL_TIMEOUT),
            None => Err(SidecarError::NotRunning),
        });
        let (result, events) = flow(
            &app.state::<VaultHandle>(),
            &checker,
            &app.state::<CheckedProxy>(),
        );
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(ProxyError::Storage))
}

fn production() -> CheckTarget {
    CheckTarget {
        url: PROXY_CHECK_URL.to_owned(),
        timeout_ms: CHECK_TIMEOUT_MS,
    }
}

fn run<T>(
    app: &AppHandle,
    vault: &VaultHandle,
    flow: impl FnOnce(&mut super::AppVault) -> Result<T, ProxyError>,
) -> Result<T, ProxyError> {
    let (outer, events) = vault.call(|v| Ok(flow(v)));
    emit_events(app, events);
    outer.map_err(ProxyError::from).and_then(|inner| inner)
}

/// Every proxy in the order it was added, with its last check.
#[tauri::command]
#[specta::specta]
pub async fn list_proxies(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Vec<ProxyRow>, ProxyError> {
    run(&app, &vault, list_with)
}

/// «Check and save»: checks the proxy through the sidecar; a working one is kept in the core for «Save proxy».
#[tauri::command]
#[specta::specta]
pub async fn check_new_proxy(
    app: AppHandle,
    draft: ProxyDraft,
) -> Result<ProxyCheckResult, ProxyError> {
    with_checker(app, move |vault, checker, slot| {
        check_new_with(vault, checker, slot, &production(), draft)
    })
    .await
}

/// «Save proxy»: stores the proxy that passed the check, its password in the vault, and points the profile at it.
#[tauri::command]
#[specta::specta]
pub async fn save_checked_proxy(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    slot: State<'_, CheckedProxy>,
    profile_id: Option<String>,
) -> Result<String, ProxyError> {
    run(&app, &vault, |v| {
        save_checked_with(v, &slot, profile_id.as_deref())
    })
}

/// «Cancel» or a changed field: the checked proxy and its password are dropped.
#[tauri::command]
#[specta::specta]
pub async fn forget_checked_proxy(slot: State<'_, CheckedProxy>) -> Result<(), ProxyError> {
    slot.clear();
    Ok(())
}

/// «Check» of a stored proxy; the result is kept with it.
#[tauri::command]
#[specta::specta]
pub async fn check_proxy(app: AppHandle, proxy_id: String) -> Result<ProxyCheckResult, ProxyError> {
    with_checker(app, move |vault, checker, _| {
        check_stored_with(vault, checker, &production(), &proxy_id)
    })
    .await
}

/// «Use proxy»: the profile points at the proxy, or at none for `null`.
#[tauri::command]
#[specta::specta]
pub async fn set_profile_proxy(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    profile_id: String,
    proxy_id: Option<String>,
) -> Result<(), ProxyError> {
    run(&app, &vault, |v| {
        assign_with(v, &profile_id, proxy_id.as_deref())
    })
}

/// «Edit proxy» opens with the stored fields, the login and whether a password is kept (never the password).
#[tauri::command]
#[specta::specta]
pub async fn proxy_form(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    proxy_id: String,
) -> Result<ProxyForm, ProxyError> {
    run(&app, &vault, |v| proxy_form_with(v, &proxy_id))
}

/// «Check and save» of «Edit proxy»: checks the edited proxy; a working one is kept in the core for the save.
#[tauri::command]
#[specta::specta]
pub async fn check_edited_proxy(
    app: AppHandle,
    edit: ProxyEdit,
) -> Result<ProxyCheckResult, ProxyError> {
    with_checker(app, move |vault, checker, slot| {
        check_edited_with(vault, checker, slot, &production(), edit)
    })
    .await
}

/// «Save proxy» of «Edit proxy»: stores the edit that passed the check.
#[tauri::command]
#[specta::specta]
pub async fn update_checked_proxy(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    slot: State<'_, CheckedProxy>,
) -> Result<(), ProxyError> {
    run(&app, &vault, |v| update_checked_with(v, &slot))
}

/// «Delete proxy»: the row and its password record; its profiles go without a proxy.
#[tauri::command]
#[specta::specta]
pub async fn delete_proxy(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    proxy_id: String,
) -> Result<(), ProxyError> {
    run(&app, &vault, |v| delete_with(v, &proxy_id))
}

#[cfg(test)]
mod checker_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_edit;
