//! The page of one profile (P03, ADR 0070): its wallets with their exact value, its accounts and its proxy without
//! any secret (only whether one is stored), every project with this profile's progress and its notes, read at once;
//! and the notes saved. The summary of the page is the profile's row of the list (P01), read apart, so it stands
//! while the tabs load or fail. The log keeps the length of a note, never its text.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::flow::{from_db, open_database};
use super::{ProfileError, ProxyState, TaskProgress, proxy_state, run};
use crate::commands::{AppVault, UsdAmount, VaultHandle};
use crate::db::{
    ActivityLog, ProfileAccount, ProfileDetail, ProfileProject, ProfileProxy, ProfileWallet,
    Profiles,
};

/// A wallet of the profile: its network kind (`evm`…), the whole address and the sum of its valued balances.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileWalletRow {
    pub chain: String,
    pub address: String,
    /// `null` before any balance of it is valued.
    pub usd: Option<UsdAmount>,
}

/// An account of the profile: its kind as stored (`twitter`… `other`), its login and whether its password or
/// token is in the vault. Never the secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileAccountRow {
    /// The id the account commands take (P04).
    pub id: String,
    pub kind: String,
    pub login: String,
    pub stored: bool,
}

/// The proxy of the profile with its last check (P05): `unchecked` and no reply time before the first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileProxyInfo {
    pub id: String,
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub login: Option<String>,
    pub stored: bool,
    pub state: ProxyState,
    pub reply_ms: Option<u32>,
}

/// The persistent browser profile (B1): none exists before the browser runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BrowserProfileInfo {
    pub size_mb: u32,
    /// ISO UTC.
    pub last_used: String,
}

/// A project with this profile's progress; the status is the projects module's word (`new`, `active`, `claim`…).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileProjectRow {
    pub id: String,
    pub name: String,
    pub status: String,
    pub tasks: TaskProgress,
}

/// Everything the tabs of the profile page show.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfilePage {
    pub wallets: Vec<ProfileWalletRow>,
    pub accounts: Vec<ProfileAccountRow>,
    pub proxy: Option<ProfileProxyInfo>,
    /// `null` until the browser profiles (B1).
    pub browser: Option<BrowserProfileInfo>,
    pub projects: Vec<ProfileProjectRow>,
    pub notes: String,
}

fn wallet(w: ProfileWallet) -> ProfileWalletRow {
    ProfileWalletRow {
        chain: w.chain_key,
        address: w.address,
        usd: w.usd.map(|usd| UsdAmount {
            raw: usd.raw,
            decimals: usd.decimals,
        }),
    }
}

fn account(a: ProfileAccount) -> ProfileAccountRow {
    ProfileAccountRow {
        id: a.id,
        kind: a.kind,
        login: a.login,
        stored: a.stored,
    }
}

fn proxy(p: ProfileProxy) -> ProfileProxyInfo {
    ProfileProxyInfo {
        id: p.id,
        scheme: p.scheme,
        host: p.host,
        port: p.port,
        login: p.login,
        stored: p.stored,
        state: proxy_state(true, p.check),
        reply_ms: p.check.and_then(|c| c.reply_ms),
    }
}

fn project(p: ProfileProject) -> ProfileProjectRow {
    ProfileProjectRow {
        id: p.id,
        name: p.name,
        status: p.status,
        tasks: TaskProgress {
            done: p.done,
            total: p.total,
        },
    }
}

pub fn profile_page_with(vault: &mut AppVault, id: &str) -> Result<ProfilePage, ProfileError> {
    let data = ProfileDetail::new(open_database(vault)?)
        .read(id)
        .map_err(from_db)?;
    Ok(ProfilePage {
        wallets: data.wallets.into_iter().map(wallet).collect(),
        accounts: data.accounts.into_iter().map(account).collect(),
        proxy: data.proxy.map(proxy),
        browser: None,
        projects: data.projects.into_iter().map(project).collect(),
        notes: data.notes,
    })
}

/// Saves the notes and logs `profile=<id>; chars=<n>` in one transaction.
pub fn save_notes_with(vault: &mut AppVault, id: &str, notes: &str) -> Result<(), ProfileError> {
    let database = open_database(vault)?;
    let batch = database.begin_batch().map_err(from_db)?;
    Profiles::new(database.clone())
        .set_notes(id, notes)
        .map_err(from_db)?;
    let details = format!("profile={id}; chars={}", notes.chars().count());
    ActivityLog::new(database)
        .append("profiles", "notes", &details)
        .map_err(from_db)?;
    batch.commit().map_err(from_db)
}

/// The tabs of one profile; `NotFound` for an unknown one.
#[tauri::command]
#[specta::specta]
pub async fn profile_page(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    profile_id: String,
) -> Result<ProfilePage, ProfileError> {
    run(&app, &vault, |v| profile_page_with(v, &profile_id))
}

/// Replaces the notes of a profile.
#[tauri::command]
#[specta::specta]
pub async fn save_profile_notes(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    profile_id: String,
    notes: String,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| save_notes_with(v, &profile_id, &notes))
}
