//! The flows behind the project commands (J01, ADR 0074).

use super::{ProjectError, ProjectInput, ProjectProgress, ProjectRow, ProjectStatus};
use crate::commands::{AppVault, ChainKey};
use crate::db::{ActivityLog, Database, DbError, NewProject, ProjectSummary, Projects};
use crate::vault::VaultState;

const AUDIT_CATEGORY: &str = "projects";

pub(super) fn from_db(error: DbError) -> ProjectError {
    match error {
        DbError::Closed => ProjectError::Locked,
        DbError::NotFound => ProjectError::NotFound,
        _ => ProjectError::Storage,
    }
}

pub(super) fn open_database(vault: &mut AppVault) -> Result<Database, ProjectError> {
    match vault.status().map_err(ProjectError::from)? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(ProjectError::Locked),
    }
}

pub(super) fn audit(database: &Database, action: &str, details: &str) -> Result<(), ProjectError> {
    ActivityLog::new(database.clone())
        .append(AUDIT_CATEGORY, action, details)
        .map(|_| ())
        .map_err(from_db)
}

/// The project to store: the name trimmed (empty is refused), each network once in the order given.
fn stored(input: &ProjectInput) -> Result<NewProject, ProjectError> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(ProjectError::NameEmpty);
    }
    let mut chains: Vec<String> = Vec::new();
    for chain in &input.chains {
        let key = chain.stored().to_owned();
        if !chains.contains(&key) {
            chains.push(key);
        }
    }
    Ok(NewProject {
        name: name.to_owned(),
        description: input.description.clone(),
        status: input.status.stored().to_owned(),
        chains,
    })
}

fn chain_of(stored: &str) -> Option<ChainKey> {
    ChainKey::ALL.into_iter().find(|c| c.stored() == stored)
}

fn row_of(summary: ProjectSummary) -> Result<ProjectRow, ProjectError> {
    let status = ProjectStatus::from_stored(&summary.status).ok_or(ProjectError::Storage)?;
    let chains = summary
        .chains
        .iter()
        .map(|c| chain_of(c).ok_or(ProjectError::Storage))
        .collect::<Result<_, _>>()?;
    Ok(ProjectRow {
        id: summary.id,
        name: summary.name,
        description: summary.description,
        chains,
        status,
        tasks: summary.tasks,
        plugins: summary.plugins,
        profiles: ProjectProgress {
            done: summary.done,
            total: summary.total,
        },
        updated_at: summary.updated_at,
    })
}

pub fn list_with(vault: &mut AppVault) -> Result<Vec<ProjectRow>, ProjectError> {
    let list = Projects::new(open_database(vault)?)
        .list()
        .map_err(from_db)?;
    list.into_iter().map(row_of).collect()
}

fn details(id: &str, project: &NewProject) -> String {
    format!(
        "project={id}; status={}; networks={}",
        project.status,
        project.chains.len()
    )
}

pub fn create_with(vault: &mut AppVault, input: &ProjectInput) -> Result<String, ProjectError> {
    let database = open_database(vault)?;
    let project = stored(input)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let id = Projects::new(database.clone())
        .create(project.clone())
        .map_err(from_db)?;
    audit(&database, "create", &details(&id, &project))?;
    batch.commit().map_err(from_db)?;
    Ok(id)
}

pub fn update_with(
    vault: &mut AppVault,
    id: &str,
    input: &ProjectInput,
) -> Result<(), ProjectError> {
    let database = open_database(vault)?;
    let project = stored(input)?;
    let batch = database.begin_batch().map_err(from_db)?;
    Projects::new(database.clone())
        .update(id, &project)
        .map_err(from_db)?;
    audit(&database, "edit", &details(id, &project))?;
    batch.commit().map_err(from_db)
}

/// All or nothing: a project with runs, or an unknown one, changes nothing.
pub fn delete_with(vault: &mut AppVault, id: &str) -> Result<(), ProjectError> {
    let database = open_database(vault)?;
    let projects = Projects::new(database.clone());
    if !projects.exists(id).map_err(from_db)? {
        return Err(ProjectError::NotFound);
    }
    if projects.has_runs(id).map_err(from_db)? {
        return Err(ProjectError::HasRuns);
    }
    let (tasks, marks) = projects.deletion_counts(id).map_err(from_db)?;
    let batch = database.begin_batch().map_err(from_db)?;
    projects.delete(id).map_err(from_db)?;
    audit(
        &database,
        "delete",
        &format!("project={id}; tasks={tasks}; marks={marks}"),
    )?;
    batch.commit().map_err(from_db)
}
