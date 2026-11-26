//! The notes of a project (J03): saved as typed, as the notes of a profile (P03, Q88); one transaction with a log
//! line of the id and the length, never the text. Saving the notes is not an edit of the project.

use tauri::{AppHandle, State};

use super::flow::{audit, from_db, open_database};
use super::{ProjectError, run};
use crate::commands::{AppVault, VaultHandle};
use crate::db::Projects;

pub fn save_notes_with(
    vault: &mut AppVault,
    project: &str,
    notes: &str,
) -> Result<(), ProjectError> {
    let database = open_database(vault)?;
    let batch = database.begin_batch().map_err(from_db)?;
    Projects::new(database.clone())
        .save_notes(project, notes)
        .map_err(from_db)?;
    let details = format!("project={project}; chars={}", notes.chars().count());
    audit(&database, "notes", &details)?;
    batch.commit().map_err(from_db)
}

/// Replaces the notes of a project.
#[tauri::command]
#[specta::specta]
pub async fn save_project_notes(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    project_id: String,
    notes: String,
) -> Result<(), ProjectError> {
    run(&app, &vault, |v| save_notes_with(v, &project_id, &notes))
}
