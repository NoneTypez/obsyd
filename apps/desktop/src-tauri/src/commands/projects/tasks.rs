//! The checklist of a project page (PJ-02, PJ-04, J02, ADR 0075): the page reads the tasks with their plugin and the
//! profiles that marked each, and the plugins a task can be attached to; tasks are added at the end, edited, moved
//! one place and deleted (their marks with them), each change one transaction with a log line of ids and counts,
//! never a label. A label is trimmed and must not be empty; an unknown project, task or plugin is `NotFound`; a task
//! that stands first (up) or last (down) is `Edge`. The summary of the page is the project's row of the list.

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use super::flow::{audit, from_db, open_database};
use super::{ProjectError, run};
use crate::commands::{AppVault, VaultHandle};
use crate::db::{DbError, ProjectTask, ProjectTasks, Projects, TaskMove, TaskPlugin, Violation};

/// A plugin a task is attached to, or one that can be chosen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginChoice {
    pub id: String,
    pub name: String,
    pub version: String,
}

/// One task of the checklist.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TaskRow {
    pub id: String,
    pub label: String,
    /// `null`: marked by hand.
    pub plugin: Option<PluginChoice>,
    /// Profiles that marked the task, each once.
    pub done: u32,
}

/// The checklist in its order, the enabled plugins (J02) and the notes (J03).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectPage {
    pub tasks: Vec<TaskRow>,
    pub plugins: Vec<PluginChoice>,
    /// The notes tab (J03).
    pub notes: String,
}

/// What «New task» sends.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewTask {
    pub project_id: String,
    pub label: String,
    pub plugin_id: Option<String>,
}

/// What «Edit task» sends: the label and the plugin at once.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TaskEdit {
    pub task_id: String,
    pub label: String,
    pub plugin_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TaskDirection {
    Up,
    Down,
}

fn choice(plugin: TaskPlugin) -> PluginChoice {
    PluginChoice {
        id: plugin.id,
        name: plugin.name,
        version: plugin.version,
    }
}

fn row(task: ProjectTask) -> TaskRow {
    TaskRow {
        id: task.id,
        label: task.label,
        plugin: task.plugin.map(choice),
        done: task.done,
    }
}

fn label_of(text: &str) -> Result<&str, ProjectError> {
    let label = text.trim();
    if label.is_empty() {
        Err(ProjectError::LabelEmpty)
    } else {
        Ok(label)
    }
}

/// An unknown project or plugin is refused by the schema's foreign keys.
fn missing(error: DbError) -> ProjectError {
    match error {
        DbError::Violation(Violation::ForeignKey) => ProjectError::NotFound,
        other => from_db(other),
    }
}

fn plugin_flag(plugin: &Option<String>) -> &'static str {
    if plugin.is_some() { "yes" } else { "no" }
}

/// The project of a task, or `NotFound`.
fn project_of(tasks: &ProjectTasks, task: &str) -> Result<String, ProjectError> {
    tasks
        .project_of(task)
        .map_err(from_db)?
        .ok_or(ProjectError::NotFound)
}

pub fn page_with(vault: &mut AppVault, project: &str) -> Result<ProjectPage, ProjectError> {
    let database = open_database(vault)?;
    if !Projects::new(database.clone())
        .exists(project)
        .map_err(from_db)?
    {
        return Err(ProjectError::NotFound);
    }
    let notes = Projects::new(database.clone())
        .notes(project)
        .map_err(from_db)?;
    let tasks = ProjectTasks::new(database);
    Ok(ProjectPage {
        notes,
        tasks: tasks
            .list(project)
            .map_err(from_db)?
            .into_iter()
            .map(row)
            .collect(),
        plugins: tasks
            .plugins()
            .map_err(from_db)?
            .into_iter()
            .map(choice)
            .collect(),
    })
}

pub fn add_task_with(vault: &mut AppVault, task: &NewTask) -> Result<String, ProjectError> {
    let database = open_database(vault)?;
    let label = label_of(&task.label)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let id = ProjectTasks::new(database.clone())
        .add(&task.project_id, label, task.plugin_id.as_deref())
        .map_err(missing)?;
    let details = format!(
        "project={}; task={id}; plugin={}",
        task.project_id,
        plugin_flag(&task.plugin_id)
    );
    audit(&database, "task_add", &details)?;
    batch.commit().map_err(from_db)?;
    Ok(id)
}

pub fn update_task_with(vault: &mut AppVault, edit: &TaskEdit) -> Result<(), ProjectError> {
    let database = open_database(vault)?;
    let label = label_of(&edit.label)?;
    let tasks = ProjectTasks::new(database.clone());
    let project = project_of(&tasks, &edit.task_id)?;
    let batch = database.begin_batch().map_err(from_db)?;
    tasks
        .update(&edit.task_id, label, edit.plugin_id.as_deref())
        .map_err(missing)?;
    let details = format!(
        "project={project}; task={}; plugin={}",
        edit.task_id,
        plugin_flag(&edit.plugin_id)
    );
    audit(&database, "task_edit", &details)?;
    batch.commit().map_err(from_db)
}

pub fn delete_task_with(vault: &mut AppVault, task: &str) -> Result<(), ProjectError> {
    let database = open_database(vault)?;
    let tasks = ProjectTasks::new(database.clone());
    let project = project_of(&tasks, task)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let marks = tasks.delete(task).map_err(from_db)?;
    let details = format!("project={project}; task={task}; marks={marks}");
    audit(&database, "task_delete", &details)?;
    batch.commit().map_err(from_db)
}

pub fn move_task_with(
    vault: &mut AppVault,
    task: &str,
    direction: TaskDirection,
) -> Result<(), ProjectError> {
    let database = open_database(vault)?;
    let tasks = ProjectTasks::new(database.clone());
    let project = project_of(&tasks, task)?;
    let (step, word) = match direction {
        TaskDirection::Up => (TaskMove::Up, "up"),
        TaskDirection::Down => (TaskMove::Down, "down"),
    };
    let batch = database.begin_batch().map_err(from_db)?;
    if !tasks.move_task(task, step).map_err(from_db)? {
        return Err(ProjectError::Edge);
    }
    let details = format!("project={project}; task={task}; direction={word}");
    audit(&database, "task_move", &details)?;
    batch.commit().map_err(from_db)
}

/// The checklist of a project page and the plugins a task can be attached to.
#[tauri::command]
#[specta::specta]
pub async fn project_page(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    project_id: String,
) -> Result<ProjectPage, ProjectError> {
    run(&app, &vault, |v| page_with(v, &project_id))
}

/// «Add task»: the new task stands last; returns its id.
#[tauri::command]
#[specta::specta]
pub async fn add_project_task(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    task: NewTask,
) -> Result<String, ProjectError> {
    run(&app, &vault, |v| add_task_with(v, &task))
}

/// «Save» of «Edit task».
#[tauri::command]
#[specta::specta]
pub async fn update_project_task(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    task: TaskEdit,
) -> Result<(), ProjectError> {
    run(&app, &vault, |v| update_task_with(v, &task))
}

/// «Delete task»: its marks go with it, the tasks after it move up one place.
#[tauri::command]
#[specta::specta]
pub async fn delete_project_task(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    task_id: String,
) -> Result<(), ProjectError> {
    run(&app, &vault, |v| delete_task_with(v, &task_id))
}

/// «Move up» / «Move down»: swaps the task with its neighbour.
#[tauri::command]
#[specta::specta]
pub async fn move_project_task(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    task_id: String,
    direction: TaskDirection,
) -> Result<(), ProjectError> {
    run(&app, &vault, |v| move_task_with(v, &task_id, direction))
}
