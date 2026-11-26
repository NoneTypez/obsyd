//! Project commands (J01, ADR 0074): a name is trimmed and must not be empty, networks are kept once each in
//! the order given, a project with runs is not deleted, and the log keeps ids, status and counts only.

use super::{
    ProjectError, ProjectInput, ProjectStatus, create_with, delete_with, list_with, update_with,
};
use crate::commands::ChainKey;
use crate::commands::test_fixture::{Fixture, handle, opened};
use crate::db::ActivityLog;
use crate::db::test_support::add_project_run;

fn input(name: &str, chains: &[ChainKey]) -> ProjectInput {
    ProjectInput {
        name: name.to_owned(),
        description: "Season 2 claim".to_owned(),
        chains: chains.to_vec(),
        status: ProjectStatus::Claim,
    }
}

fn make(fixture: &Fixture, project: &ProjectInput) -> Result<String, ProjectError> {
    fixture
        .call(|v| Ok(create_with(v, project)))
        .0
        .expect("runs")
}

fn audit(fixture: &Fixture) -> Vec<(String, String)> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)));
    let mut entries: Vec<_> = entries
        .expect("runs")
        .expect("reads the log")
        .into_iter()
        .filter(|e| e.category == "projects")
        .map(|e| (e.action, e.details))
        .collect();
    entries.reverse();
    entries
}

#[test]
fn a_created_project_is_listed_with_its_fields() {
    let fixture = opened();
    let id = make(
        &fixture,
        &input(
            "  Orbit Bridge ",
            &[ChainKey::Evm, ChainKey::Solana, ChainKey::Evm],
        ),
    )
    .expect("creates");
    let list = fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists");
    assert_eq!(list.len(), 1);
    let row = &list[0];
    assert_eq!(row.id, id);
    assert_eq!(row.name, "Orbit Bridge");
    assert_eq!(row.description, "Season 2 claim");
    assert_eq!(row.chains, [ChainKey::Evm, ChainKey::Solana]);
    assert_eq!(row.status, ProjectStatus::Claim);
    assert_eq!(
        (row.tasks, row.profiles.done, row.profiles.total),
        (0, 0, 0)
    );
    assert!(row.updated_at.ends_with('Z'));
    assert_eq!(
        audit(&fixture),
        [(
            "create".to_owned(),
            format!("project={id}; status=claim; networks=2")
        )]
    );
}

#[test]
fn an_empty_name_is_refused_and_nothing_is_stored() {
    let fixture = opened();
    assert_eq!(
        make(&fixture, &input("   ", &[ChainKey::Evm])),
        Err(ProjectError::NameEmpty)
    );
    let list = fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists");
    assert!(list.is_empty());
    assert!(audit(&fixture).is_empty());
}

#[test]
fn an_edit_replaces_the_project_and_is_logged() {
    let fixture = opened();
    let id = make(&fixture, &input("Prism", &[ChainKey::Evm])).expect("creates");
    let mut change = input("Prism Perps", &[ChainKey::Sui]);
    change.status = ProjectStatus::Ended;
    fixture
        .call(|v| Ok(update_with(v, &id, &change)))
        .0
        .expect("runs")
        .expect("edits");
    let list = fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists");
    assert_eq!(list[0].name, "Prism Perps");
    assert_eq!(list[0].status, ProjectStatus::Ended);
    assert_eq!(list[0].chains, [ChainKey::Sui]);
    assert_eq!(
        audit(&fixture)[1],
        (
            "edit".to_owned(),
            format!("project={id}; status=ended; networks=1")
        )
    );
    let empty = input(" ", &[]);
    let refused = fixture
        .call(|v| Ok(update_with(v, &id, &empty)))
        .0
        .expect("runs");
    assert_eq!(refused, Err(ProjectError::NameEmpty));
    let unknown = fixture
        .call(|v| {
            Ok(update_with(
                v,
                "00000000-0000-4000-8000-000000000999",
                &change,
            ))
        })
        .0
        .expect("runs");
    assert_eq!(unknown, Err(ProjectError::NotFound));
}

#[test]
fn deleting_removes_the_project_and_logs_counts() {
    let fixture = opened();
    let id = make(&fixture, &input("Aster Vault", &[ChainKey::Ton])).expect("creates");
    fixture
        .call(|v| Ok(delete_with(v, &id)))
        .0
        .expect("runs")
        .expect("deletes");
    let list = fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists");
    assert!(list.is_empty());
    assert_eq!(
        audit(&fixture)[1],
        (
            "delete".to_owned(),
            format!("project={id}; tasks=0; marks=0")
        )
    );
    let again = fixture.call(|v| Ok(delete_with(v, &id))).0.expect("runs");
    assert_eq!(again, Err(ProjectError::NotFound));
}

#[test]
fn a_project_with_runs_is_refused_and_kept() {
    let fixture = opened();
    let id = make(&fixture, &input("Nebula L2", &[ChainKey::Evm])).expect("creates");
    fixture
        .call(|v| {
            add_project_run(&v.store_mut().database(), &id);
            Ok(())
        })
        .0
        .expect("runs");
    let refused = fixture.call(|v| Ok(delete_with(v, &id))).0.expect("runs");
    assert_eq!(refused, Err(ProjectError::HasRuns));
    let list = fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists");
    assert_eq!(list.len(), 1);
}

#[test]
fn a_locked_vault_answers_locked() {
    let fixture = handle();
    let listed = fixture.call(|v| Ok(list_with(v))).0.expect("runs");
    assert_eq!(listed, Err(ProjectError::Locked));
}
