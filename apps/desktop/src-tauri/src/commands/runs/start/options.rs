//! The choices of the wizard (RN03): every project with its status, its profiles and the plugins of its tasks;
//! every task plugin with its switch (a disabled one is shown and cannot be chosen, criterion 2); the groups.

use serde_json::Value;

use super::{RunGroupOption, RunOptions, RunPluginOption, RunProjectOption, StartRunError};
use crate::commands::projects::ProjectStatus;
use crate::db::{Database, InstalledPlugin, Plugins, Profiles, Projects, RunCandidates};

fn is_task(plugin: &InstalledPlugin) -> bool {
    serde_json::from_str::<Value>(&plugin.manifest)
        .is_ok_and(|manifest| manifest["kind"].as_str() == Some("task"))
}

pub fn options_with(database: &Database) -> Result<RunOptions, StartRunError> {
    let candidates = RunCandidates::new(database.clone());
    let projects = Projects::new(database.clone())
        .list()?
        .into_iter()
        .map(|project| {
            Ok(RunProjectOption {
                plugins: candidates.project_plugins(&project.id)?,
                status: ProjectStatus::from_stored(&project.status)
                    .ok_or(StartRunError::Storage)?,
                profiles: project.total,
                name: project.name,
                id: project.id,
            })
        })
        .collect::<Result<Vec<_>, StartRunError>>()?;
    let plugins = Plugins::new(database.clone())
        .list()?
        .into_iter()
        .filter(is_task)
        .map(|plugin| RunPluginOption {
            id: plugin.id,
            name: plugin.name,
            version: plugin.version,
            enabled: plugin.enabled,
        })
        .collect();
    let groups = Profiles::new(database.clone())
        .groups()?
        .into_iter()
        .map(|group| RunGroupOption {
            id: group.id,
            name: group.name,
        })
        .collect();
    Ok(RunOptions {
        projects,
        plugins,
        groups,
    })
}
