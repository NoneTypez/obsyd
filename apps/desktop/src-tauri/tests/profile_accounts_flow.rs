//! P04 criteria 1 and 2 (ADR 0071) on the real encrypted database in a scratch folder: the password or token of an
//! account goes into the vault only. The page, the list, the deletion summary, the audit log and the database file
//! never hold it; it comes back only through the reveal after the master password, and both the reveal and a
//! refusal are logged. Every value is fictional.

mod common;

use common::evm::{PASSWORD, opened_vault};
use common::{Scratch, contains};
use obsyd_core::commands::{
    AccountChange, NewAccountRequest, NewProfileRequest, ProfileError, VaultHandle,
    add_account_with, create_profile_with, list_profiles_with, profile_deletion_with,
    profile_page_with, remove_account_with, reveal_account_with, update_account_with,
};
use obsyd_core::db::ActivityLog;

// check:secrets-allow: fictional values of the test
const SECRET: &str = "fictional-account-pass-4417";
const TOKEN: &str = "fictional-account-token-9032";

fn call<T>(vault: &VaultHandle, flow: impl FnOnce(&mut obsyd_core::commands::AppVault) -> T) -> T {
    vault.call(|v| Ok(flow(v))).0.expect("the vault call runs")
}

fn outputs(vault: &VaultHandle, profile: &str) -> Vec<String> {
    let page = call(vault, |v| profile_page_with(v, profile)).expect("reads the page");
    let list = call(vault, list_profiles_with).expect("lists");
    let deletion =
        call(vault, |v| profile_deletion_with(v, &[profile.to_owned()])).expect("counts");
    let log = call(vault, |v| {
        ActivityLog::new(v.store_mut().database()).recent(50)
    })
    .expect("reads the log");
    vec![
        serde_json::to_string(&page).expect("serializes"),
        serde_json::to_string(&list).expect("serializes"),
        serde_json::to_string(&deletion).expect("serializes"),
        format!("{log:?}"),
    ]
}

#[test]
fn the_secret_of_an_account_stays_in_the_vault_and_comes_back_only_after_the_password() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let profile = call(&vault, |v| {
        create_profile_with(
            v,
            &NewProfileRequest {
                name: "Farm 014".to_owned(),
                group_id: None,
                proxy_id: None,
                notes: String::new(),
            },
        )
    })
    .expect("creates a profile");
    let request = NewAccountRequest {
        profile_id: profile.clone(),
        kind: "twitter".to_owned(),
        login: "farm014_x".to_owned(),
        secret: Some(SECRET.to_owned()),
    };
    let account = call(&vault, |v| add_account_with(v, request)).expect("adds");
    for text in outputs(&vault, &profile) {
        assert!(!text.contains(SECRET), "{text}");
    }
    let file = std::fs::read(scratch.file("obsyd.db")).expect("the database file exists");
    assert!(!contains(&file, SECRET.as_bytes()), "the file is encrypted");

    let refused = call(&vault, |v| {
        reveal_account_with(v, &account, "not-the-password".to_owned())
    });
    assert_eq!(refused.map(|k| k.value), Err(ProfileError::WrongPassword));
    let shown = call(&vault, |v| {
        reveal_account_with(v, &account, PASSWORD.to_owned())
    })
    .expect("reveals");
    assert_eq!(shown.value, SECRET);
    assert!(
        !format!("{shown:?}").contains(SECRET),
        "Debug hides the value"
    );

    let change = AccountChange {
        account_id: account.clone(),
        kind: "discord".to_owned(),
        login: "farm014#2210".to_owned(),
        secret: Some(TOKEN.to_owned()),
    };
    call(&vault, |v| update_account_with(v, change)).expect("changes");
    for text in outputs(&vault, &profile) {
        assert!(!text.contains(TOKEN) && !text.contains(SECRET), "{text}");
    }
    let shown = call(&vault, |v| {
        reveal_account_with(v, &account, PASSWORD.to_owned())
    })
    .expect("reveals");
    assert_eq!(shown.value, TOKEN);

    let log = call(&vault, |v| {
        ActivityLog::new(v.store_mut().database()).recent(50)
    })
    .expect("reads the log");
    let reveals: Vec<_> = log
        .iter()
        .filter(|e| e.category == "profiles" && e.action.starts_with("reveal"))
        .map(|e| e.action.as_str())
        .collect();
    assert_eq!(reveals.len(), 3, "{reveals:?}");
    assert_eq!(reveals.iter().filter(|a| **a == "reveal_denied").count(), 1);

    call(&vault, |v| remove_account_with(v, &account)).expect("removes");
    let gone = call(&vault, |v| {
        reveal_account_with(v, &account, PASSWORD.to_owned())
    });
    assert_eq!(gone.map(|k| k.value), Err(ProfileError::UnknownAccount));
}
