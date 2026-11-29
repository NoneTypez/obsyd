//! The list, the switch and the deletion of plugins (PL04, ADR 0083). A deletion takes the row in one transaction
//! with its audit line — the tasks and past runs stay, without a plugin — and then asks the sidecar to remove the
//! version's files; a plugin a going or paused run holds is not deleted.

use std::path::Path;

use super::super::install::remove_version;
use super::super::{PluginError, PluginPins, SidecarCall};
use super::{ManifestView, PluginRow};
use crate::db::{ActivityLog, Database, PluginSummary, Plugins};

fn row_of(summary: PluginSummary) -> PluginRow {
    let plugin = summary.plugin;
    let view: ManifestView = serde_json::from_str(&plugin.manifest).unwrap_or_default();
    PluginRow {
        id: plugin.id,
        key: plugin.key,
        name: plugin.name,
        description: view.description,
        version: plugin.version,
        hash: plugin.code_hash,
        kind: view.kind,
        requests: view.requests,
        enabled: plugin.enabled,
        used_in: summary.used_in,
        installed_at: plugin.created_at,
        tested_at: plugin.tested_at,
    }
}

pub fn list_with(database: &Database) -> Result<Vec<PluginRow>, PluginError> {
    let rows = Plugins::new(database.clone()).overview()?;
    Ok(rows.into_iter().map(row_of).collect())
}

/// Turns a plugin on or off with its audit line, in one transaction.
pub fn set_enabled_with(database: &Database, id: &str, enabled: bool) -> Result<(), PluginError> {
    let batch = database.begin_batch()?;
    Plugins::new(database.clone()).set_enabled(id, enabled)?;
    let action = if enabled { "enable" } else { "disable" };
    ActivityLog::new(database.clone()).append("plugins", action, &format!("plugin={id}"))?;
    batch.commit()?;
    Ok(())
}

pub fn delete_with(
    database: &Database,
    call: SidecarCall<'_>,
    pins: &PluginPins,
    root: &Path,
    id: &str,
) -> Result<(), PluginError> {
    let plugins = Plugins::new(database.clone());
    let batch = database.begin_batch()?;
    let plugin = plugins.get(id)?;
    if plugins.held_by_run(id)? {
        return Err(PluginError::InActiveRun);
    }
    let tasks = plugins.remove(id)?;
    let details = format!("plugin={id}; tasks={tasks}");
    ActivityLog::new(database.clone()).append("plugins", "delete", &details)?;
    batch.commit()?;
    if !pins.in_use(&plugin.key, &plugin.code_hash) {
        remove_version(call, root, &plugin.key, &plugin.code_hash);
    }
    Ok(())
}
