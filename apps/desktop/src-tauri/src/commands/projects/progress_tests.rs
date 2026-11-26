//! Progress, marks by hand, volume and notes of a project (J03): the matrix names networks as the window knows
//! them; a mark names a profile or one of its wallets (a pool wallet is refused), a second mark adds nothing; every
//! mark and every save of the notes is one log line of ids and counts, never a label, a name or the text.

use super::notes::save_notes_with;
use super::progress::{MarkDone, MarkTarget, mark_with, progress_with};
use super::volume::volume_with;
use super::{ProjectError, ProjectInput, ProjectStatus, create_with, page_with};
use crate::commands::ChainKey;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::test_support::add_secret;
use crate::db::{
    ActivityLog, Database, NewProfile, NewWallet, Profiles, ProjectTasks, WalletOrigin, Wallets,
};

const MISSING: &str = "00000000-0000-4000-8000-000000000999";

fn database(fixture: &Fixture) -> Database {
    fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("opens")
}

struct Setup {
    project: String,
    task: String,
    profile: String,
    wallet: String,
    pool: String,
}

fn setup(fixture: &Fixture) -> Setup {
    let input = ProjectInput {
        name: "Nebula L2".to_owned(),
        description: String::new(),
        chains: vec![ChainKey::Evm],
        status: ProjectStatus::Active,
    };
    let project = fixture
        .call(|v| Ok(create_with(v, &input)))
        .0
        .expect("runs")
        .expect("creates");
    let db = database(fixture);
    let task = ProjectTasks::new(db.clone())
        .add(&project, "Bridge ETH to Nebula", None)
        .expect("adds a task");
    let profile = Profiles::new(db.clone())
        .create(NewProfile {
            label: "Farm 014".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile");
    let wallet = |owner: Option<&str>, address: &str| {
        Wallets::new(db.clone())
            .insert(NewWallet {
                profile_id: owner.map(str::to_owned),
                chain_key: "evm".to_owned(),
                address: address.to_owned(),
                secret_id: add_secret(&db),
                origin: WalletOrigin::Generated,
                label: String::new(),
            })
            .expect("adds a wallet")
    };
    Setup {
        wallet: wallet(Some(&profile), "0x52908400098527886E0F7030069857D2E4169EE7"),
        pool: wallet(None, "0x8617E340B3D01FA5F11F306F4090FD50E238070D"),
        project,
        task,
        profile,
    }
}

fn mark(fixture: &Fixture, task: &str, target: MarkTarget) -> Result<bool, ProjectError> {
    let request = MarkDone {
        task_id: task.to_owned(),
        target,
    };
    fixture
        .call(|v| Ok(mark_with(v, &request, "2026-11-26T12:00:00Z")))
        .0
        .expect("runs")
        .map(|r| r.added)
}

fn log(fixture: &Fixture) -> Vec<(String, String)> {
    let mut entries: Vec<_> = ActivityLog::new(database(fixture))
        .recent(20)
        .expect("reads the log")
        .into_iter()
        .filter(|e| e.category == "projects" && (e.action == "task_mark" || e.action == "notes"))
        .map(|e| (e.action, e.details))
        .collect();
    entries.reverse();
    entries
}

#[test]
fn the_matrix_names_the_wallets_networks_and_a_mark_shows_in_it() {
    let fixture = opened();
    let s = setup(&fixture);
    assert_eq!(
        mark(
            &fixture,
            &s.task,
            MarkTarget::Profile {
                id: s.profile.clone()
            }
        ),
        Ok(true)
    );
    let matrix = fixture
        .call(|v| Ok(progress_with(v, &s.project)))
        .0
        .expect("runs")
        .expect("reads");
    assert_eq!(matrix.tasks[0].label, "Bridge ETH to Nebula");
    assert_eq!(matrix.rows[0].profile_id, s.profile);
    assert_eq!(matrix.rows[0].done, std::slice::from_ref(&s.task));
    assert_eq!(matrix.wallets.len(), 1);
    assert_eq!(
        (matrix.wallets[0].id.as_str(), matrix.wallets[0].chain),
        (s.wallet.as_str(), ChainKey::Evm)
    );
}

#[test]
fn a_mark_of_a_wallet_takes_its_profile_and_a_second_mark_adds_nothing() {
    let fixture = opened();
    let s = setup(&fixture);
    let target = || MarkTarget::Wallet {
        id: s.wallet.clone(),
    };
    assert_eq!(mark(&fixture, &s.task, target()), Ok(true));
    assert_eq!(mark(&fixture, &s.task, target()), Ok(false));
    let details = |added: &str| {
        format!(
            "project={}; task={}; profile={}; wallet=yes; added={added}",
            s.project, s.task, s.profile
        )
    };
    assert_eq!(
        log(&fixture),
        [
            ("task_mark".to_owned(), details("yes")),
            ("task_mark".to_owned(), details("no"))
        ]
    );
}

#[test]
fn a_pool_wallet_an_unknown_task_profile_or_wallet_is_refused_and_logs_nothing() {
    let fixture = opened();
    let s = setup(&fixture);
    let pool = MarkTarget::Wallet { id: s.pool.clone() };
    assert_eq!(
        mark(&fixture, &s.task, pool),
        Err(ProjectError::WalletWithoutProfile)
    );
    let profile = MarkTarget::Profile {
        id: s.profile.clone(),
    };
    assert_eq!(
        mark(&fixture, MISSING, profile),
        Err(ProjectError::NotFound)
    );
    let nobody = MarkTarget::Profile {
        id: MISSING.to_owned(),
    };
    assert_eq!(mark(&fixture, &s.task, nobody), Err(ProjectError::NotFound));
    let no_wallet = MarkTarget::Wallet {
        id: MISSING.to_owned(),
    };
    assert_eq!(
        mark(&fixture, &s.task, no_wallet),
        Err(ProjectError::NotFound)
    );
    assert!(log(&fixture).is_empty());
}

#[test]
fn the_volume_of_an_unknown_project_is_not_found_and_a_known_one_lists_every_profile() {
    let fixture = opened();
    let s = setup(&fixture);
    let read = |id: &str| fixture.call(|v| Ok(volume_with(v, id))).0.expect("runs");
    assert_eq!(read(MISSING).map(|_| ()), Err(ProjectError::NotFound));
    let volume = read(&s.project).expect("reads");
    assert_eq!(volume.rows.len(), 1);
    assert_eq!(
        (volume.rows[0].name.as_str(), volume.rows[0].transactions),
        ("Farm 014", 0)
    );
    assert_eq!(
        (
            volume.volume.clone(),
            volume.fees.clone(),
            volume.rows[0].last.clone()
        ),
        (None, None, None)
    );
}

#[test]
fn notes_are_saved_logged_by_length_only_and_read_with_the_page() {
    let fixture = opened();
    let s = setup(&fixture);
    let save = |id: &str, text: &str| {
        fixture
            .call(|v| Ok(save_notes_with(v, id, text)))
            .0
            .expect("runs")
    };
    assert_eq!(save(&s.project, "Claim opens in two weeks."), Ok(()));
    assert_eq!(save(MISSING, "x"), Err(ProjectError::NotFound));
    let page = fixture
        .call(|v| Ok(page_with(v, &s.project)))
        .0
        .expect("runs")
        .expect("reads");
    assert_eq!(page.notes, "Claim opens in two weeks.");
    assert_eq!(
        log(&fixture),
        [(
            "notes".to_owned(),
            format!("project={}; chars=25", s.project)
        )]
    );
}
