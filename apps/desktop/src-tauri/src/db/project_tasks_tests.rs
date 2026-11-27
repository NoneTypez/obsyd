//! The checklist of a project (J02, ADR 0075): tasks in order without gaps, each with its plugin or none and the
//! profiles that marked it. Every change stamps the project's edit time. A deleted plugin leaves its tasks without
//! a plugin (ADR 0020).

use super::test_support::{add_project, count_rows, memory_database};
use super::{Database, DbError, NewProfile, Profiles, ProjectTasks, TaskMove, Violation};

fn profile(database: &Database, label: &str) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: label.to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile")
}

fn plugin(database: &Database, name: &str, enabled: bool) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO plugins (id, key, name, version, code_hash, enabled) VALUES (?1, ?1, ?2, '0.9.3', 'hash', ?3)",
                (&id, name, enabled),
            )?;
            Ok(())
        })
        .expect("adds a plugin");
    id
}

fn mark(database: &Database, project: &str, task: &str, profile: &str) {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO task_completions (id, project_id, task_id, profile_id, completed_at) \
                 VALUES (?1, ?2, ?3, ?4, '2030-01-02T03:04:05Z')",
                (super::new_id(), project, task, profile),
            )?;
            Ok(())
        })
        .expect("marks a task");
}

fn orders(database: &Database, project: &str) -> Vec<(String, u32)> {
    database
        .with(|conn| {
            let mut query = conn.prepare(
                "SELECT label, order_index FROM project_tasks WHERE project_id = ?1 ORDER BY order_index",
            )?;
            let rows = query.query_map([project], |row| Ok((row.get(0)?, row.get(1)?)))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
        .expect("reads the order")
}

fn edited(database: &Database, project: &str) -> Option<String> {
    database
        .with(|conn| {
            Ok(conn.query_row(
                "SELECT updated_at FROM projects WHERE id = ?1",
                [project],
                |row| row.get(0),
            )?)
        })
        .expect("reads the edit time")
}

fn checklist(labels: &[&str]) -> (Database, String, Vec<String>) {
    let database = memory_database();
    let project = add_project(&database);
    let tasks = ProjectTasks::new(database.clone());
    let ids = labels
        .iter()
        .map(|label| tasks.add(&project, label, None).expect("adds a task"))
        .collect();
    (database, project, ids)
}

#[test]
fn tasks_are_added_at_the_end_in_order() {
    let (database, project, _) = checklist(&["Bridge", "Swap", "Claim"]);
    assert_eq!(
        orders(&database, &project),
        vec![
            ("Bridge".to_owned(), 0),
            ("Swap".to_owned(), 1),
            ("Claim".to_owned(), 2)
        ]
    );
    let listed = ProjectTasks::new(database).list(&project).expect("lists");
    let labels: Vec<_> = listed.iter().map(|t| t.label.as_str()).collect();
    assert_eq!(labels, ["Bridge", "Swap", "Claim"]);
}

#[test]
fn a_task_counts_each_profile_that_marked_it_once() {
    let (database, project, ids) = checklist(&["Bridge", "Swap"]);
    let first = profile(&database, "Farm 001");
    let second = profile(&database, "Farm 002");
    mark(&database, &project, &ids[0], &first);
    mark(&database, &project, &ids[0], &second);
    mark(&database, &project, &ids[1], &first);
    let listed = ProjectTasks::new(database).list(&project).expect("lists");
    assert_eq!(listed[0].done, 2);
    assert_eq!(listed[1].done, 1);
}

#[test]
fn a_task_shows_its_plugin_with_the_version() {
    let database = memory_database();
    let project = add_project(&database);
    let bridge = plugin(&database, "bridge", true);
    let tasks = ProjectTasks::new(database.clone());
    tasks
        .add(&project, "Bridge", Some(&bridge))
        .expect("adds a task");
    tasks.add(&project, "Discord", None).expect("adds a task");
    let listed = tasks.list(&project).expect("lists");
    let attached = listed[0].plugin.as_ref().expect("has a plugin");
    assert_eq!(
        (attached.name.as_str(), attached.version.as_str()),
        ("bridge", "0.9.3")
    );
    assert!(listed[1].plugin.is_none());
}

#[test]
fn deleting_a_plugin_leaves_its_tasks_without_a_plugin() {
    let database = memory_database();
    let project = add_project(&database);
    let owner = profile(&database, "Farm 001");
    let bridge = plugin(&database, "bridge", true);
    let tasks = ProjectTasks::new(database.clone());
    let task = tasks
        .add(&project, "Bridge", Some(&bridge))
        .expect("adds a task");
    mark(&database, &project, &task, &owner);
    database
        .with(|conn| Ok(conn.execute("DELETE FROM plugins WHERE id = ?1", [&bridge])?))
        .expect("deletes the plugin");
    let listed = tasks.list(&project).expect("lists");
    assert_eq!(listed.len(), 1);
    assert!(listed[0].plugin.is_none());
    assert_eq!(listed[0].done, 1);
}

#[test]
fn only_enabled_plugins_can_be_chosen() {
    let database = memory_database();
    plugin(&database, "swap", true);
    plugin(&database, "bridge", true);
    plugin(&database, "old", false);
    let names: Vec<_> = ProjectTasks::new(database)
        .plugins()
        .expect("lists")
        .into_iter()
        .map(|p| p.name)
        .collect();
    assert_eq!(names, ["bridge", "swap"]);
}

#[test]
fn an_unknown_plugin_or_project_is_refused() {
    let (database, project, ids) = checklist(&["Bridge"]);
    let tasks = ProjectTasks::new(database);
    let missing = "00000000-0000-4000-8000-000000000999";
    assert_eq!(
        tasks.add(&project, "Swap", Some(missing)),
        Err(DbError::Violation(Violation::ForeignKey))
    );
    assert_eq!(
        tasks.add(missing, "Swap", None),
        Err(DbError::Violation(Violation::ForeignKey))
    );
    assert_eq!(tasks.update(missing, "Swap", None), Err(DbError::NotFound));
    assert_eq!(
        tasks.update(&ids[0], "Swap", Some(missing)),
        Err(DbError::Violation(Violation::ForeignKey))
    );
}

#[test]
fn editing_a_task_replaces_its_label_and_plugin() {
    let (database, project, ids) = checklist(&["Bridge"]);
    let swap = plugin(&database, "swap", true);
    let tasks = ProjectTasks::new(database);
    tasks
        .update(&ids[0], "Swap on DEX", Some(&swap))
        .expect("edits");
    let listed = tasks.list(&project).expect("lists");
    assert_eq!(listed[0].label, "Swap on DEX");
    assert_eq!(
        listed[0].plugin.as_ref().map(|p| p.name.as_str()),
        Some("swap")
    );
    tasks.update(&ids[0], "Swap on DEX", None).expect("edits");
    assert!(tasks.list(&project).expect("lists")[0].plugin.is_none());
}

#[test]
fn deleting_a_task_closes_the_gap_and_takes_its_marks() {
    let (database, project, ids) = checklist(&["Bridge", "Swap", "Mint", "Claim"]);
    let owner = profile(&database, "Farm 001");
    mark(&database, &project, &ids[1], &owner);
    mark(&database, &project, &ids[2], &owner);
    let tasks = ProjectTasks::new(database.clone());
    assert_eq!(tasks.delete(&ids[1]), Ok(1));
    assert_eq!(
        orders(&database, &project),
        vec![
            ("Bridge".to_owned(), 0),
            ("Mint".to_owned(), 1),
            ("Claim".to_owned(), 2)
        ]
    );
    assert_eq!(count_rows(&database, "task_completions"), 1);
    assert_eq!(tasks.delete(&ids[1]), Err(DbError::NotFound));
}

#[test]
fn a_task_moves_up_and_down_by_one_place() {
    let (database, project, ids) = checklist(&["Bridge", "Swap", "Mint"]);
    let tasks = ProjectTasks::new(database.clone());
    assert_eq!(tasks.move_task(&ids[2], TaskMove::Up), Ok(true));
    let labels = |db: &Database| -> Vec<String> {
        orders(db, &project)
            .into_iter()
            .map(|(label, _)| label)
            .collect()
    };
    assert_eq!(labels(&database), ["Bridge", "Mint", "Swap"]);
    assert_eq!(tasks.move_task(&ids[0], TaskMove::Down), Ok(true));
    assert_eq!(labels(&database), ["Mint", "Bridge", "Swap"]);
    let indices: Vec<u32> = orders(&database, &project)
        .into_iter()
        .map(|(_, i)| i)
        .collect();
    assert_eq!(indices, [0, 1, 2]);
}

#[test]
fn a_task_at_the_edge_does_not_move() {
    let (database, project, ids) = checklist(&["Bridge", "Swap"]);
    let tasks = ProjectTasks::new(database.clone());
    assert_eq!(tasks.move_task(&ids[0], TaskMove::Up), Ok(false));
    assert_eq!(tasks.move_task(&ids[1], TaskMove::Down), Ok(false));
    assert_eq!(
        orders(&database, &project),
        vec![("Bridge".to_owned(), 0), ("Swap".to_owned(), 1)]
    );
    let missing = "00000000-0000-4000-8000-000000000999";
    assert_eq!(
        tasks.move_task(missing, TaskMove::Up),
        Err(DbError::NotFound)
    );
}

#[test]
fn every_change_of_the_checklist_stamps_the_project() {
    let (database, project, _) = checklist(&[]);
    assert_eq!(edited(&database, &project), None);
    let tasks = ProjectTasks::new(database.clone());
    let first = tasks.add(&project, "Bridge", None).expect("adds");
    let added = edited(&database, &project).expect("stamped by the add");
    let second = tasks.add(&project, "Swap", None).expect("adds");
    tasks.update(&first, "Bridge ETH", None).expect("edits");
    tasks.move_task(&second, TaskMove::Up).expect("moves");
    tasks.delete(&first).expect("deletes");
    let last = edited(&database, &project).expect("stamped");
    assert!(last >= added);
}

#[test]
fn the_project_of_a_task_is_known() {
    let (database, project, ids) = checklist(&["Bridge"]);
    let tasks = ProjectTasks::new(database);
    assert_eq!(tasks.project_of(&ids[0]), Ok(Some(project)));
    assert_eq!(
        tasks.project_of("00000000-0000-4000-8000-000000000999"),
        Ok(None)
    );
}

#[test]
fn the_list_counts_the_plugins_of_a_project_once_each() {
    let database = memory_database();
    let project = add_project(&database);
    let bridge = plugin(&database, "bridge", true);
    let swap = plugin(&database, "swap", true);
    let tasks = ProjectTasks::new(database.clone());
    tasks
        .add(&project, "Bridge in", Some(&bridge))
        .expect("adds");
    tasks
        .add(&project, "Bridge out", Some(&bridge))
        .expect("adds");
    tasks.add(&project, "Swap", Some(&swap)).expect("adds");
    tasks.add(&project, "Discord", None).expect("adds");
    let listed = super::Projects::new(database).list().expect("lists");
    assert_eq!((listed[0].tasks, listed[0].plugins), (4, 2));
}
