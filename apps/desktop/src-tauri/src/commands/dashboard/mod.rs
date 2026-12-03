//! The layout of the dashboard (B02, ADR 0104): which widgets stand where on its 12-column grid. It is a
//! setting of the person (Q10 A), kept in `app_settings` under `dashboard.layout`, so a backup carries it. Not a
//! secret and not an action with money: no audit. Nothing stored (or a stored value that no longer passes the
//! rules) reads as `None`, and the window draws its default layout.

pub mod layout;
pub mod overview;

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_overview;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{Database, DbError, Settings};
use crate::vault::{Clock, SystemClock, VaultError, VaultState};

use layout::{LayoutRefusal, check_layout};
use overview::{DashboardOverview, overview_with};

/// The `app_settings` key of the layout.
pub const LAYOUT_KEY: &str = "dashboard.layout";

/// One widget on the grid: column and row of its top left cell (from 0), width and height in cells.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct LayoutItem {
    pub id: String,
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum DashboardError {
    Locked,
    /// The layout breaks a rule; the stored one is kept.
    Refused {
        reason: LayoutRefusal,
    },
    Storage,
}

impl From<VaultError> for DashboardError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            _ => Self::Storage,
        }
    }
}

fn database(vault: &mut AppVault) -> Result<Database, DashboardError> {
    match vault.status()? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(DashboardError::Locked),
    }
}

fn settings(vault: &mut AppVault) -> Result<Settings, DashboardError> {
    database(vault).map(Settings::new)
}

fn storage<T>(result: Result<T, DbError>) -> Result<T, DashboardError> {
    result.map_err(|error| match error {
        DbError::Closed => DashboardError::Locked,
        _ => DashboardError::Storage,
    })
}

pub fn layout_with(vault: &mut AppVault) -> Result<Option<Vec<LayoutItem>>, DashboardError> {
    let stored = storage(settings(vault)?.get(LAYOUT_KEY))?;
    Ok(stored
        .and_then(|text| serde_json::from_str::<Vec<LayoutItem>>(&text).ok())
        .filter(|items| check_layout(items).is_ok()))
}

pub fn save_layout_with(vault: &mut AppVault, items: &[LayoutItem]) -> Result<(), DashboardError> {
    let settings = settings(vault)?;
    check_layout(items).map_err(|reason| DashboardError::Refused { reason })?;
    let text = serde_json::to_string(items).map_err(|_| DashboardError::Storage)?;
    storage(settings.set(LAYOUT_KEY, &text))
}

pub fn reset_layout_with(vault: &mut AppVault) -> Result<(), DashboardError> {
    storage(settings(vault)?.remove(LAYOUT_KEY))
}

fn run<T>(
    app: &AppHandle,
    vault: &VaultHandle,
    flow: impl FnOnce(&mut AppVault) -> Result<T, DashboardError>,
) -> Result<T, DashboardError> {
    let (outer, events) = vault.call(|v| Ok(flow(v)));
    emit_events(app, events);
    outer.map_err(DashboardError::from).and_then(|inner| inner)
}

/// The kept layout, or `null` for the default one.
#[tauri::command]
#[specta::specta]
pub async fn dashboard_layout(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Option<Vec<LayoutItem>>, DashboardError> {
    run(&app, &vault, layout_with)
}

/// Keeps a layout after the rules; a refused one leaves the kept layout as it was.
#[tauri::command]
#[specta::specta]
pub async fn save_dashboard_layout(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    items: Vec<LayoutItem>,
) -> Result<(), DashboardError> {
    run(&app, &vault, |v| save_layout_with(v, &items))
}

/// «Reset»: forgets the kept layout, so the default one is drawn.
#[tauri::command]
#[specta::specta]
pub async fn reset_dashboard_layout(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<(), DashboardError> {
    run(&app, &vault, reset_layout_with)
}

/// The wallet count, the unpriced wallets, the top wallets and the steps of «Get started» (B03).
#[tauri::command]
#[specta::specta]
pub async fn dashboard_overview(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<DashboardOverview, DashboardError> {
    let now = SystemClock.now_ms();
    run(&app, &vault, |v| overview_with(v, now))
}
