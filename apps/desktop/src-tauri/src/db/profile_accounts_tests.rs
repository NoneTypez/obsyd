//! Accounts of a profile (P04, ADR 0071): added, changed, pointed at another vault record and removed. The secret
//! itself never reaches this table, only the id of its record.

use super::test_support::{add_secret_of, memory_database};
use super::{DbError, NewAccount, NewProfile, ProfileAccounts, Profiles, Violation, new_id};

fn profile(database: &super::Database) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 014".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile")
}

fn account(profile_id: &str, kind: &str, login: &str) -> NewAccount {
    NewAccount {
        profile_id: profile_id.to_owned(),
        kind: kind.to_owned(),
        login: login.to_owned(),
        secret_id: None,
    }
}

#[test]
fn an_account_is_added_and_read_back() {
    let database = memory_database();
    let owner = profile(&database);
    let secret = add_secret_of(&database, 4);
    let accounts = ProfileAccounts::new(database);
    let id = accounts
        .add(NewAccount {
            secret_id: Some(secret),
            ..account(&owner, "twitter", "farm014_x")
        })
        .expect("adds");
    let stored = accounts.get(&id).expect("reads");
    assert_eq!(stored.id, id);
    assert_eq!(stored.profile_id, owner);
    assert_eq!(stored.kind, "twitter");
    assert_eq!(stored.login, "farm014_x");
    assert_eq!(stored.secret_id, Some(secret));
}

#[test]
fn the_same_login_of_a_service_twice_in_a_profile_is_its_own_violation() {
    let database = memory_database();
    let owner = profile(&database);
    let accounts = ProfileAccounts::new(database);
    accounts
        .add(account(&owner, "discord", "farm014#2210"))
        .expect("adds");
    assert_eq!(
        accounts.add(account(&owner, "discord", "farm014#2210")),
        Err(DbError::Violation(Violation::AccountTaken))
    );
    accounts
        .add(account(&owner, "telegram", "farm014#2210"))
        .expect("another service may have the login");
}

#[test]
fn an_account_changes_its_service_and_login() {
    let database = memory_database();
    let owner = profile(&database);
    let accounts = ProfileAccounts::new(database);
    let id = accounts
        .add(account(&owner, "twitter", "old"))
        .expect("adds");
    accounts
        .update(&id, "github", "farm014-dev")
        .expect("changes");
    let stored = accounts.get(&id).expect("reads");
    assert_eq!(
        (stored.kind.as_str(), stored.login.as_str()),
        ("github", "farm014-dev")
    );
    assert_eq!(
        accounts.update(&new_id(), "github", "x"),
        Err(DbError::NotFound)
    );
}

#[test]
fn an_account_points_at_another_record_and_the_old_one_can_go() {
    let database = memory_database();
    let owner = profile(&database);
    let old = add_secret_of(&database, 4);
    let new = add_secret_of(&database, 4);
    let accounts = ProfileAccounts::new(database.clone());
    let id = accounts
        .add(NewAccount {
            secret_id: Some(old),
            ..account(&owner, "email", "farm014@mailbox.example")
        })
        .expect("adds");
    accounts
        .set_secret(&id, Some(new))
        .expect("points at the new record");
    assert_eq!(accounts.get(&id).expect("reads").secret_id, Some(new));
    database
        .with(|conn| Ok(conn.execute("DELETE FROM secrets WHERE id = ?1", [old.0])?))
        .expect("the old record is free");
}

#[test]
fn an_account_is_removed_and_an_unknown_one_is_not_found() {
    let database = memory_database();
    let owner = profile(&database);
    let accounts = ProfileAccounts::new(database);
    let id = accounts
        .add(account(&owner, "phone", "+0000"))
        .expect("adds");
    accounts.delete(&id).expect("removes");
    assert_eq!(accounts.get(&id), Err(DbError::NotFound));
    assert_eq!(accounts.delete(&id), Err(DbError::NotFound));
}

#[test]
fn a_profile_is_edited_whole() {
    let database = memory_database();
    let owner = profile(&database);
    let profiles = Profiles::new(database);
    let group = profiles.create_group("Main farm").expect("creates");
    profiles
        .update(&owner, "Farm 015", Some(&group), "a note")
        .expect("edits");
    let stored = profiles.get(&owner).expect("reads");
    assert_eq!(stored.label, "Farm 015");
    assert_eq!(stored.group_id.as_deref(), Some(group.as_str()));
    assert_eq!(stored.notes, "a note");
    assert_eq!(
        profiles.update(&new_id(), "x", None, ""),
        Err(DbError::NotFound)
    );
}

#[test]
fn the_accounts_of_one_service_of_a_profile_are_read_with_their_records() {
    let database = memory_database();
    let (owner, other) = (profile(&database), profile(&database));
    let secret = add_secret_of(&database, 6);
    let accounts = ProfileAccounts::new(database);
    for (who, kind, login) in [
        (&owner, "discord", "farm014"),
        (&owner, "discord", "farm014_alt"),
        (&owner, "github", "farm014-gh"),
        (&other, "discord", "farm015"),
    ] {
        accounts
            .add(NewAccount {
                secret_id: Some(secret),
                ..account(who, kind, login)
            })
            .expect("adds");
    }
    let found = accounts.of_service(&owner, "discord").expect("reads");
    let logins: Vec<&str> = found.iter().map(|it| it.login.as_str()).collect();
    assert_eq!(logins, ["farm014", "farm014_alt"]);
    assert!(found.iter().all(|it| it.secret_id == Some(secret)));
    assert!(
        accounts
            .of_service(&owner, "twitter")
            .expect("reads")
            .is_empty()
    );
}
