//! Projects (J01, ADR 0074): created with their networks, edited, deleted with their tasks and marks; a project
//! with runs stays. The list counts the profiles that finished every task and shows the latest change.

use super::test_support::{add_project, add_project_run, memory_database};
use super::{Database, DbError, NewProfile, NewProject, Profiles, Projects};

const NOW: &str = "2030-01-02T03:04:05Z";

fn project(name: &str, chains: &[&str]) -> NewProject {
    NewProject {
        name: name.to_owned(),
        description: "Season 2".to_owned(),
        status: "new".to_owned(),
        chains: chains.iter().map(|c| (*c).to_owned()).collect(),
    }
}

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

fn task(database: &Database, project: &str, order: u32) -> String {
    let id = format!("00000000-0000-4000-8000-0000000001{order:02}");
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO project_tasks (id, project_id, label, order_index) VALUES (?1, ?2, 'Bridge', ?3)",
                (&id, project, order),
            )?;
            Ok(())
        })
        .expect("adds a task");
    id
}

fn mark(database: &Database, project: &str, task: &str, profile: &str, at: &str) {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO task_completions (id, project_id, task_id, profile_id, completed_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                (super::new_id(), project, task, profile, at),
            )?;
            Ok(())
        })
        .expect("marks a task");
}

#[test]
fn a_project_is_listed_with_its_networks_in_the_order_given() {
    let projects = Projects::new(memory_database());
    let id = projects
        .create(project("Orbit Bridge", &["evm", "solana"]))
        .expect("creates");
    let list = projects.list().expect("lists");
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].id, id);
    assert_eq!(list[0].name, "Orbit Bridge");
    assert_eq!(list[0].description, "Season 2");
    assert_eq!(list[0].status, "new");
    assert_eq!(list[0].chains, ["evm", "solana"]);
    assert_eq!((list[0].tasks, list[0].done, list[0].total), (0, 0, 0));
}

#[test]
fn finished_counts_the_profiles_with_every_task_marked() {
    let database = memory_database();
    let projects = Projects::new(database.clone());
    let id = projects
        .create(project("Nebula L2", &["evm"]))
        .expect("creates");
    let first = task(&database, &id, 0);
    let second = task(&database, &id, 1);
    let all = profile(&database, "Farm 001");
    let half = profile(&database, "Farm 002");
    profile(&database, "Farm 003");
    mark(&database, &id, &first, &all, NOW);
    mark(&database, &id, &second, &all, NOW);
    mark(&database, &id, &first, &half, NOW);
    let row = &projects.list().expect("lists")[0];
    assert_eq!((row.tasks, row.done, row.total), (2, 1, 3));
}

#[test]
fn a_project_without_tasks_has_nobody_finished() {
    let database = memory_database();
    let projects = Projects::new(database.clone());
    projects.create(project("Kite DEX", &[])).expect("creates");
    profile(&database, "Farm 001");
    let row = &projects.list().expect("lists")[0];
    assert_eq!((row.tasks, row.done, row.total), (0, 0, 1));
    assert!(row.chains.is_empty());
}

#[test]
fn updated_is_the_latest_of_creation_edit_and_mark() {
    let database = memory_database();
    let projects = Projects::new(database.clone());
    let id = projects
        .create(project("Helix Lend", &["evm"]))
        .expect("creates");
    let created = projects.list().expect("lists")[0].updated_at.clone();
    assert!(created.starts_with("20"), "{created}");
    let first = task(&database, &id, 0);
    let who = profile(&database, "Farm 001");
    mark(&database, &id, &first, &who, "2999-01-01T00:00:00Z");
    assert_eq!(
        projects.list().expect("lists")[0].updated_at,
        "2999-01-01T00:00:00Z"
    );
}

#[test]
fn an_edit_replaces_fields_and_networks_and_stamps_the_time() {
    let projects = Projects::new(memory_database());
    let id = projects
        .create(project("Prism", &["evm", "solana"]))
        .expect("creates");
    let mut change = project("Prism Perps", &["sui", "ton"]);
    change.status = "claim".to_owned();
    change.description = "Claim by 15 December".to_owned();
    projects.update(&id, &change).expect("edits");
    let row = &projects.list().expect("lists")[0];
    assert_eq!(row.name, "Prism Perps");
    assert_eq!(row.status, "claim");
    assert_eq!(row.description, "Claim by 15 December");
    assert_eq!(row.chains, ["sui", "ton"]);
    assert_eq!(
        projects.update("00000000-0000-4000-8000-000000000999", &change),
        Err(DbError::NotFound)
    );
}

#[test]
fn deleting_takes_tasks_networks_and_marks_and_counts_them_first() {
    let database = memory_database();
    let projects = Projects::new(database.clone());
    let id = projects
        .create(project("Aster Vault", &["sui"]))
        .expect("creates");
    let first = task(&database, &id, 0);
    let who = profile(&database, "Farm 001");
    mark(&database, &id, &first, &who, NOW);
    assert_eq!(projects.deletion_counts(&id), Ok((1, 1)));
    projects.delete(&id).expect("deletes");
    assert!(projects.list().expect("lists").is_empty());
    let left: u32 = database
        .with(|conn| {
            Ok(conn.query_row(
                "SELECT (SELECT count(*) FROM project_tasks) + (SELECT count(*) FROM project_networks) \
                 + (SELECT count(*) FROM task_completions)",
                [],
                |row| row.get(0),
            )?)
        })
        .expect("counts");
    assert_eq!(left, 0);
    assert_eq!(Profiles::new(database).list().expect("lists").len(), 1);
    assert_eq!(projects.delete(&id), Err(DbError::NotFound));
}

#[test]
fn a_project_with_runs_is_known_and_not_deleted() {
    let database = memory_database();
    let projects = Projects::new(database.clone());
    let id = add_project(&database);
    assert_eq!(projects.has_runs(&id), Ok(false));
    add_project_run(&database, &id);
    assert_eq!(projects.has_runs(&id), Ok(true));
    assert!(projects.delete(&id).is_err());
}

#[test]
fn exists_tells_a_stored_project() {
    let database = memory_database();
    let projects = Projects::new(database.clone());
    let id = add_project(&database);
    assert_eq!(projects.exists(&id), Ok(true));
    assert_eq!(
        projects.exists("00000000-0000-4000-8000-000000000999"),
        Ok(false)
    );
}

#[test]
fn notes_are_saved_and_read_back_without_stamping_an_edit() {
    let database = memory_database();
    let projects = Projects::new(database.clone());
    let id = projects
        .create(project("Nebula", &["evm"]))
        .expect("creates");
    assert_eq!(projects.notes(&id).expect("reads"), "");
    projects
        .save_notes(&id, "Claim opens in two weeks.")
        .expect("saves");
    assert_eq!(
        projects.notes(&id).expect("reads"),
        "Claim opens in two weeks."
    );
    let stamped: Option<String> = database
        .with(|conn| Ok(conn.query_row("SELECT updated_at FROM projects", [], |r| r.get(0))?))
        .expect("reads the stamp");
    assert_eq!(stamped, None);
    let unknown = "00000000-0000-4000-8000-000000000999";
    assert_eq!(projects.save_notes(unknown, "x"), Err(DbError::NotFound));
    assert_eq!(projects.notes(unknown), Err(DbError::NotFound));
}
