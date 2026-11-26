//! Accounts of a profile, their secret shown again and «Edit profile» (P04, ADR 0071): the secret goes into the vault
//! and never comes back except through the reveal after the password; every change and every reveal is logged
//! without a login or a secret.

use super::{
    AccountChange, NewAccountRequest, ProfileEdit, ProfileError, add_account_with,
    create_group_with, create_profile_with, deletion_with, profile_page_with, remove_account_with,
    reveal_account_with, update_account_with, update_profile_with,
};
use crate::commands::test_fixture::{Fixture, PASSWORD, opened};
use crate::db::test_support::{add_running_profile_item, count_rows};
use crate::db::{ActivityLog, Profiles};

// check:secrets-allow: fictional values of the tests, never a real password or token
const SECRET: &str = "fictional-pass-5521";
const OTHER: &str = "fictional-token-7730";

fn profile(fixture: &Fixture) -> String {
    let request = super::NewProfileRequest {
        name: "Farm 014".to_owned(),
        group_id: None,
        proxy_id: None,
        notes: String::new(),
    };
    let (made, _) = fixture.call(|v| Ok(create_profile_with(v, &request)));
    made.expect("runs").expect("creates")
}

fn add(
    fixture: &Fixture,
    profile_id: &str,
    kind: &str,
    login: &str,
    secret: Option<&str>,
) -> Result<String, ProfileError> {
    let request = NewAccountRequest {
        profile_id: profile_id.to_owned(),
        kind: kind.to_owned(),
        login: login.to_owned(),
        secret: secret.map(str::to_owned),
    };
    fixture
        .call(|v| Ok(add_account_with(v, request)))
        .0
        .expect("runs")
}

fn change(
    fixture: &Fixture,
    id: &str,
    kind: &str,
    login: &str,
    secret: Option<&str>,
) -> Result<(), ProfileError> {
    let request = AccountChange {
        account_id: id.to_owned(),
        kind: kind.to_owned(),
        login: login.to_owned(),
        secret: secret.map(str::to_owned),
    };
    fixture
        .call(|v| Ok(update_account_with(v, request)))
        .0
        .expect("runs")
}

fn reveal(fixture: &Fixture, id: &str, password: &str) -> Result<String, ProfileError> {
    let (shown, _) = fixture.call(|v| Ok(reveal_account_with(v, id, password.to_owned())));
    shown.expect("runs").map(|key| key.value)
}

fn audit(fixture: &Fixture) -> Vec<(String, String)> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(30)));
    let mut entries: Vec<_> = entries
        .expect("runs")
        .expect("reads the log")
        .into_iter()
        .filter(|e| e.category == "profiles")
        .map(|e| (e.action, e.details))
        .collect();
    entries.reverse();
    entries
}

fn secrets(fixture: &Fixture) -> i64 {
    fixture
        .call(|v| Ok(count_rows(&v.store_mut().database(), "secrets")))
        .0
        .expect("runs")
}

#[test]
fn an_added_account_shows_on_the_page_without_its_secret() {
    let fixture = opened();
    let owner = profile(&fixture);
    let id = add(&fixture, &owner, "twitter", "  farm014_x  ", Some(SECRET)).expect("adds");
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, &owner)));
    let page = page.expect("runs").expect("reads");
    assert_eq!(page.accounts.len(), 1);
    let row = &page.accounts[0];
    assert_eq!(
        (
            row.id.as_str(),
            row.kind.as_str(),
            row.login.as_str(),
            row.stored
        ),
        (id.as_str(), "twitter", "farm014_x", true)
    );
    let json = serde_json::to_string(&page).expect("serializes");
    assert!(!json.contains(SECRET), "{json}");
    assert_eq!(secrets(&fixture), 1);
    let log = audit(&fixture);
    assert_eq!(log.last().map(|e| e.0.as_str()), Some("account_add"));
    let details = &log.last().expect("logged").1;
    assert_eq!(
        details,
        &format!("profile={owner}; kind=twitter; secret=yes")
    );
}

#[test]
fn an_account_without_a_secret_has_no_record() {
    let fixture = opened();
    let owner = profile(&fixture);
    add(&fixture, &owner, "phone", "+0000", None).expect("adds");
    add(
        &fixture,
        &owner,
        "email",
        "farm014@mailbox.example",
        Some(""),
    )
    .expect("adds");
    assert_eq!(secrets(&fixture), 0);
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, &owner)));
    assert!(
        page.expect("runs")
            .expect("reads")
            .accounts
            .iter()
            .all(|a| !a.stored)
    );
}

#[test]
fn an_empty_login_a_repeated_one_and_an_unknown_profile_are_refused() {
    let fixture = opened();
    let owner = profile(&fixture);
    assert_eq!(
        add(&fixture, &owner, "discord", "   ", Some(SECRET)),
        Err(ProfileError::LoginEmpty)
    );
    add(&fixture, &owner, "discord", "farm014#2210", Some(SECRET)).expect("adds");
    assert_eq!(
        add(&fixture, &owner, "discord", "farm014#2210", Some(OTHER)),
        Err(ProfileError::AccountTaken)
    );
    assert_eq!(
        add(
            &fixture,
            "no-such-profile-0000000000000000000000",
            "discord",
            "x",
            None
        ),
        Err(ProfileError::NotFound)
    );
    assert_eq!(
        add(&fixture, &owner, "myspace", "x", None),
        Err(ProfileError::Storage)
    );
    assert_eq!(secrets(&fixture), 1, "a refused add leaves no record");
}

#[test]
fn discord_and_github_keep_a_token_and_the_rest_a_password() {
    let fixture = opened();
    let owner = profile(&fixture);
    for (kind, login) in [
        ("twitter", "a"),
        ("discord", "b"),
        ("telegram", "c"),
        ("email", "d"),
        ("github", "e"),
    ] {
        add(&fixture, &owner, kind, login, Some(SECRET)).expect("adds");
    }
    let (counts, _) = fixture.call(|v| Ok(deletion_with(v, std::slice::from_ref(&owner))));
    let counts = counts.expect("runs").expect("counts");
    assert_eq!(
        (counts.accounts, counts.passwords, counts.tokens),
        (5, 3, 2)
    );
}

#[test]
fn the_secret_is_shown_only_after_the_password_and_both_are_logged() {
    let fixture = opened();
    let owner = profile(&fixture);
    let id = add(&fixture, &owner, "twitter", "farm014_x", Some(SECRET)).expect("adds");
    assert_eq!(
        reveal(&fixture, &id, "not-the-password"),
        Err(ProfileError::WrongPassword)
    );
    assert_eq!(reveal(&fixture, &id, PASSWORD).as_deref(), Ok(SECRET));
    let (shown, _) = fixture.call(|v| Ok(reveal_account_with(v, &id, PASSWORD.to_owned())));
    assert_eq!(shown.expect("runs").expect("reveals").hide_after_ms, 20_000);
    let log = audit(&fixture);
    let reveals: Vec<_> = log.iter().filter(|e| e.0.starts_with("reveal")).collect();
    let details = format!("account={id}; kind=twitter");
    assert_eq!(reveals[0], &("reveal_denied".to_owned(), details.clone()));
    assert_eq!(reveals[1], &("reveal_secret".to_owned(), details));
    assert!(
        log.iter()
            .all(|e| !e.1.contains(SECRET) && !e.1.contains("farm014_x"))
    );
}

#[test]
fn an_account_without_a_secret_or_unknown_has_nothing_to_show() {
    let fixture = opened();
    let owner = profile(&fixture);
    let id = add(&fixture, &owner, "phone", "+0000", None).expect("adds");
    assert_eq!(reveal(&fixture, &id, PASSWORD), Err(ProfileError::NotFound));
    assert_eq!(
        reveal(&fixture, "no-such-account", PASSWORD),
        Err(ProfileError::UnknownAccount)
    );
}

#[test]
fn a_change_without_a_secret_keeps_the_record_and_a_new_one_replaces_it() {
    let fixture = opened();
    let owner = profile(&fixture);
    let id = add(&fixture, &owner, "twitter", "farm014_x", Some(SECRET)).expect("adds");
    change(&fixture, &id, "github", "farm014-dev", None).expect("changes");
    assert_eq!(reveal(&fixture, &id, PASSWORD).as_deref(), Ok(SECRET));
    change(&fixture, &id, "github", "farm014-dev", Some(OTHER)).expect("changes the secret");
    assert_eq!(reveal(&fixture, &id, PASSWORD).as_deref(), Ok(OTHER));
    assert_eq!(secrets(&fixture), 1, "the old record is deleted");
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, &owner)));
    let page = page.expect("runs").expect("reads");
    assert_eq!(
        (
            page.accounts[0].kind.as_str(),
            page.accounts[0].login.as_str()
        ),
        ("github", "farm014-dev")
    );
    let edits: Vec<_> = audit(&fixture)
        .into_iter()
        .filter(|e| e.0 == "account_edit")
        .collect();
    assert_eq!(
        edits[0].1,
        format!("profile={owner}; kind=github; secret=no")
    );
    assert_eq!(
        edits[1].1,
        format!("profile={owner}; kind=github; secret=yes")
    );
}

#[test]
fn a_refused_change_keeps_the_account_and_its_record() {
    let fixture = opened();
    let owner = profile(&fixture);
    add(&fixture, &owner, "discord", "taken", None).expect("adds");
    let id = add(&fixture, &owner, "twitter", "farm014_x", Some(SECRET)).expect("adds");
    assert_eq!(
        change(&fixture, &id, "discord", "taken", Some(OTHER)),
        Err(ProfileError::AccountTaken)
    );
    assert_eq!(
        change(&fixture, &id, "discord", " ", None),
        Err(ProfileError::LoginEmpty)
    );
    assert_eq!(
        change(&fixture, "no-such-account", "discord", "x", None),
        Err(ProfileError::UnknownAccount)
    );
    assert_eq!(reveal(&fixture, &id, PASSWORD).as_deref(), Ok(SECRET));
    assert_eq!(secrets(&fixture), 1);
}

#[test]
fn a_removed_account_takes_its_record_but_not_during_a_run() {
    let fixture = opened();
    let owner = profile(&fixture);
    let id = add(&fixture, &owner, "twitter", "farm014_x", Some(SECRET)).expect("adds");
    let (busy, _) = fixture.call(|v| {
        add_running_profile_item(&v.store_mut().database(), &owner);
        Ok(remove_account_with(v, &id))
    });
    assert_eq!(busy.expect("runs"), Err(ProfileError::InActiveRun));
    let other = profile(&fixture);
    let free = add(&fixture, &other, "github", "farm-dev", Some(OTHER)).expect("adds");
    let (removed, _) = fixture.call(|v| Ok(remove_account_with(v, &free)));
    removed.expect("runs").expect("removes");
    assert_eq!(secrets(&fixture), 1);
    let (again, _) = fixture.call(|v| Ok(remove_account_with(v, &free)));
    assert_eq!(again.expect("runs"), Err(ProfileError::UnknownAccount));
    let last = audit(&fixture).pop().expect("logged");
    assert_eq!(
        last,
        (
            "account_remove".to_owned(),
            format!("profile={other}; kind=github; secret=yes")
        )
    );
}

#[test]
fn a_profile_is_edited_with_a_trimmed_name_its_group_and_notes() {
    let fixture = opened();
    let owner = profile(&fixture);
    let (group, _) = fixture.call(|v| Ok(create_group_with(v, "Main farm")));
    let group = group.expect("runs").expect("creates");
    let edit = |name: &str, group: Option<&str>| ProfileEdit {
        profile_id: owner.clone(),
        name: name.to_owned(),
        group_id: group.map(str::to_owned),
        proxy_id: None,
        notes: "Season 2".to_owned(),
    };
    let (done, _) =
        fixture.call(|v| Ok(update_profile_with(v, &edit("  Farm 015 ", Some(&group)))));
    done.expect("runs").expect("edits");
    let (stored, _) = fixture.call(|v| Ok(Profiles::new(v.store_mut().database()).get(&owner)));
    let stored = stored.expect("runs").expect("reads");
    assert_eq!(
        (
            stored.label.as_str(),
            stored.group_id.as_deref(),
            stored.notes.as_str()
        ),
        ("Farm 015", Some(group.as_str()), "Season 2")
    );
    let (empty, _) = fixture.call(|v| Ok(update_profile_with(v, &edit("  ", None))));
    assert_eq!(empty.expect("runs"), Err(ProfileError::NameEmpty));
    let (unknown, _) =
        fixture.call(|v| Ok(update_profile_with(v, &edit("x", Some("no-such-group")))));
    assert_eq!(unknown.expect("runs"), Err(ProfileError::NotFound));
    let last = audit(&fixture).pop().expect("logged");
    assert_eq!(
        last,
        (
            "edit".to_owned(),
            format!("profile={owner}; group=yes; proxy=no; chars=8")
        )
    );
}
