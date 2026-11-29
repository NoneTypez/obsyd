//! Creating, moving and deleting profiles (P02): a name is trimmed and must not be empty; a move or a deletion
//! is one transaction; a deleted profile's wallets go to the pool and its accounts and their secrets go with it.

use super::{
    MoveProfiles, NewProfileRequest, ProfileError, create_group_with, create_profile_with,
    delete_profiles_with, deletion_with, groups_with, list_with, move_profiles_with,
};
use crate::commands::test_fixture::{Fixture, handle, opened};
use crate::db::test_support::{
    add_account, add_running_profile_item, add_secret, add_secret_of, count_rows,
};
use crate::db::{ActivityLog, NewWallet, WalletOrigin, Wallets};

const PASSWORD: u8 = 4;
const TOKEN: u8 = 6;

fn request(name: &str, group: Option<&str>) -> NewProfileRequest {
    NewProfileRequest {
        name: name.to_owned(),
        group_id: group.map(str::to_owned),
        proxy_id: None,
        notes: "Season 2".to_owned(),
    }
}

fn make(fixture: &Fixture, name: &str, group: Option<&str>) -> String {
    let (made, _) = fixture.call(|v| Ok(create_profile_with(v, &request(name, group))));
    made.expect("runs").expect("creates")
}

fn group(fixture: &Fixture, name: &str) -> String {
    let (made, _) = fixture.call(|v| Ok(create_group_with(v, name)));
    made.expect("runs").expect("creates")
}

fn add_wallet(fixture: &Fixture, profile: &str, chain: &str, address: &str) -> String {
    let (made, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let secret_id = add_secret(&database);
        Ok(Wallets::new(database).insert(NewWallet {
            profile_id: Some(profile.to_owned()),
            chain_key: chain.to_owned(),
            address: address.to_owned(),
            secret_id,
            origin: WalletOrigin::Generated,
            label: String::new(),
        }))
    });
    made.expect("runs").expect("adds a wallet")
}

fn audit(fixture: &Fixture) -> Vec<(String, String, String)> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)));
    let entries = entries.expect("runs").expect("reads the log");
    entries
        .into_iter()
        .filter(|e| e.category == "profiles")
        .map(|e| (e.category, e.action, e.details))
        .collect()
}

fn rows(fixture: &Fixture, table: &str) -> i64 {
    let (count, _) = fixture.call(|v| Ok(count_rows(&v.store_mut().database(), table)));
    count.expect("runs")
}

#[test]
fn a_profile_is_created_with_a_trimmed_name_and_its_group() {
    let fixture = opened();
    let main = group(&fixture, "Main farm");
    let id = make(&fixture, "  Farm 014  ", Some(&main));

    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    let list = list.expect("runs").expect("lists");
    assert_eq!(list.len(), 1);
    assert_eq!(
        (list[0].id.as_str(), list[0].name.as_str()),
        (id.as_str(), "Farm 014")
    );
    assert_eq!(list[0].group_id.as_deref(), Some(main.as_str()));
    let log = audit(&fixture);
    assert_eq!(log.len(), 1);
    assert_eq!(
        (log[0].1.as_str(), log[0].2.as_str()),
        ("create", "group=yes; proxy=no")
    );
}

#[test]
fn an_empty_name_or_an_unknown_group_creates_nothing() {
    let fixture = opened();
    let (empty, _) = fixture.call(|v| Ok(create_profile_with(v, &request("   ", None))));
    assert_eq!(empty.expect("runs"), Err(ProfileError::NameEmpty));
    let missing = Some("00000000-0000-4000-8000-00000000dead");
    let (unknown, _) = fixture.call(|v| Ok(create_profile_with(v, &request("Farm 1", missing))));
    assert_eq!(unknown.expect("runs"), Err(ProfileError::NotFound));
    assert_eq!(rows(&fixture, "profiles"), 0);
}

#[test]
fn profiles_move_to_a_group_and_back_to_none_all_or_nothing() {
    let fixture = opened();
    let main = group(&fixture, "Main farm");
    let first = make(&fixture, "Farm 014", None);
    let second = make(&fixture, "Farm 007", None);
    let both = vec![first.clone(), second.clone()];

    let to_main = MoveProfiles {
        profile_ids: both.clone(),
        group_id: Some(main.clone()),
    };
    let (moved, _) = fixture.call(|v| Ok(move_profiles_with(v, &to_main)));
    moved.expect("runs").expect("moves");
    let (counts, _) = fixture.call(|v| Ok(groups_with(v)));
    let counts = counts.expect("runs").expect("counts");
    assert_eq!((counts.groups[0].count, counts.ungrouped), (2, 0));

    let with_unknown = MoveProfiles {
        profile_ids: vec![
            first.clone(),
            "00000000-0000-4000-8000-00000000dead".to_owned(),
        ],
        group_id: None,
    };
    let (refused, _) = fixture.call(|v| Ok(move_profiles_with(v, &with_unknown)));
    assert_eq!(refused.expect("runs"), Err(ProfileError::NotFound));
    let (counts, _) = fixture.call(|v| Ok(groups_with(v)));
    assert_eq!(counts.expect("runs").expect("counts").groups[0].count, 2);

    let out = MoveProfiles {
        profile_ids: both,
        group_id: None,
    };
    let (moved, _) = fixture.call(|v| Ok(move_profiles_with(v, &out)));
    moved.expect("runs").expect("moves out");
    let (counts, _) = fixture.call(|v| Ok(groups_with(v)));
    assert_eq!(counts.expect("runs").expect("counts").ungrouped, 2);
    let actions: Vec<String> = audit(&fixture).into_iter().map(|e| e.2).collect();
    assert!(actions.contains(&"count=2; to=group".to_owned()));
    assert!(actions.contains(&"count=2; to=none".to_owned()));
}

#[test]
fn a_move_to_an_unknown_group_changes_nothing() {
    let fixture = opened();
    let id = make(&fixture, "Farm 014", None);
    let request = MoveProfiles {
        profile_ids: vec![id],
        group_id: Some("00000000-0000-4000-8000-00000000dead".to_owned()),
    };
    let (refused, _) = fixture.call(|v| Ok(move_profiles_with(v, &request)));
    assert_eq!(refused.expect("runs"), Err(ProfileError::NotFound));
    let (counts, _) = fixture.call(|v| Ok(groups_with(v)));
    assert_eq!(counts.expect("runs").expect("counts").ungrouped, 1);
}

/// Two profiles to delete: three wallets, four accounts (two passwords, one token, one without a secret); a third
/// profile with a wallet stays.
fn stocked(fixture: &Fixture) -> (String, String, String) {
    let first = make(fixture, "Farm 014", None);
    let second = make(fixture, "Farm 007", None);
    let kept = make(fixture, "Farm 051", None);
    add_wallet(
        fixture,
        &first,
        "evm",
        "0x00000000000000000000000000000000000000a1",
    );
    add_wallet(
        fixture,
        &first,
        "solana",
        "So1anaFictional1111111111111111111111111111",
    );
    add_wallet(
        fixture,
        &second,
        "evm",
        "0x00000000000000000000000000000000000000b2",
    );
    add_wallet(
        fixture,
        &kept,
        "evm",
        "0x00000000000000000000000000000000000000c3",
    );
    add_accounts(fixture, &first, &second);
    (first, second, kept)
}

fn add_accounts(fixture: &Fixture, first: &str, second: &str) {
    let (done, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let password = |db| Some(add_secret_of(db, PASSWORD));
        add_account(&database, first, "farm014#1", password(&database));
        add_account(
            &database,
            first,
            "farm014#2",
            Some(add_secret_of(&database, TOKEN)),
        );
        add_account(&database, second, "farm007#1", password(&database));
        add_account(&database, second, "farm007#2", None);
        Ok(())
    });
    done.expect("runs");
}

#[test]
fn the_deletion_summary_counts_what_goes_with_the_profiles() {
    let fixture = opened();
    let (first, second, _) = stocked(&fixture);
    let (summary, _) = fixture.call(|v| Ok(deletion_with(v, &[first.clone(), second.clone()])));
    let summary = summary.expect("runs").expect("counts");
    assert_eq!(
        (summary.profiles, summary.wallets, summary.accounts),
        (2, 3, 4)
    );
    assert_eq!((summary.passwords, summary.tokens), (2, 1));
}

#[test]
fn deleted_profiles_leave_their_wallets_in_the_pool_and_take_their_accounts_and_secrets() {
    let fixture = opened();
    let (first, second, kept) = stocked(&fixture);
    let secrets_before = rows(&fixture, "secrets");

    let ids = vec![first, second];
    let (deleted, _) = fixture.call(|v| Ok(delete_profiles_with(v, &ids)));
    deleted.expect("runs").expect("deletes");

    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    let list = list.expect("runs").expect("lists");
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].id, kept);
    let (wallets, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let wallets = wallets.expect("runs").expect("lists");
    assert_eq!(wallets.len(), 4, "every wallet stays");
    let pool = wallets.iter().filter(|w| w.profile_id.is_none()).count();
    assert_eq!(
        pool, 3,
        "the wallets of the deleted profiles are in the pool"
    );
    assert_eq!(rows(&fixture, "profile_accounts"), 0);
    assert_eq!(
        rows(&fixture, "secrets"),
        secrets_before - 3,
        "the three account secrets"
    );
    let log = audit(&fixture);
    let last = log.first().expect("an entry");
    assert_eq!(last.1, "delete");
    assert_eq!(last.2, "count=2; wallets=3; accounts=4; secrets=3");
}

#[test]
fn a_profile_of_a_running_run_or_an_unknown_one_stops_the_whole_deletion() {
    let fixture = opened();
    let (first, second, _) = stocked(&fixture);
    fixture
        .call(|v| {
            add_running_profile_item(&v.store_mut().database(), &second);
            Ok(())
        })
        .0
        .expect("runs");
    let ids = vec![first.clone(), second];
    let (busy, _) = fixture.call(|v| Ok(delete_profiles_with(v, &ids)));
    assert_eq!(busy.expect("runs"), Err(ProfileError::InActiveRun));

    let unknown = vec![first, "00000000-0000-4000-8000-00000000dead".to_owned()];
    let (missing, _) = fixture.call(|v| Ok(delete_profiles_with(v, &unknown)));
    assert_eq!(missing.expect("runs"), Err(ProfileError::NotFound));
    assert_eq!(rows(&fixture, "profiles"), 3);
    assert_eq!(rows(&fixture, "profile_accounts"), 4);
}

#[test]
fn the_profile_changes_wait_for_an_unlocked_vault() {
    let fixture = handle();
    let (made, _) = fixture.call(|v| Ok(create_profile_with(v, &request("Farm 014", None))));
    assert_eq!(made.expect("runs"), Err(ProfileError::Locked));
    let (summary, _) = fixture.call(|v| Ok(deletion_with(v, &[])));
    assert_eq!(summary.expect("runs").err(), Some(ProfileError::Locked));
    let (deleted, _) = fixture.call(|v| Ok(delete_profiles_with(v, &[])));
    assert_eq!(deleted.expect("runs"), Err(ProfileError::Locked));
}

#[test]
fn a_profile_is_made_and_edited_with_a_known_proxy_or_none() {
    use super::{ProfileEdit, update_profile_with};
    use crate::db::{NewProxy, Profiles, Proxies};
    let fixture = opened();
    let (proxy, _) = fixture.call(|v| {
        Ok(Proxies::new(v.store_mut().database()).add(NewProxy {
            scheme: "socks5".to_owned(),
            host: "198.51.100.24".to_owned(),
            port: 1080,
            login: None,
            secret_id: None,
        }))
    });
    let proxy = proxy.expect("runs").expect("adds");
    let with = NewProfileRequest {
        proxy_id: Some(proxy.clone()),
        ..request("Farm 014", None)
    };
    let (made, _) = fixture.call(|v| Ok(create_profile_with(v, &with)));
    let id = made.expect("runs").expect("creates");
    let stored = |fixture: &Fixture| {
        let (profile, _) = fixture.call(|v| Ok(Profiles::new(v.store_mut().database()).get(&id)));
        profile.expect("runs").expect("reads").proxy_id
    };
    assert_eq!(stored(&fixture), Some(proxy.clone()));
    let unknown = NewProfileRequest {
        proxy_id: Some("missing-id".to_owned()),
        ..request("Farm 015", None)
    };
    let (refused, _) = fixture.call(|v| Ok(create_profile_with(v, &unknown)));
    assert_eq!(refused.expect("runs"), Err(ProfileError::NotFound));
    let edit = ProfileEdit {
        profile_id: id.clone(),
        name: "Farm 014".to_owned(),
        group_id: None,
        proxy_id: None,
        notes: String::new(),
    };
    let (done, _) = fixture.call(|v| Ok(update_profile_with(v, &edit)));
    done.expect("runs").expect("edits");
    assert_eq!(stored(&fixture), None);
    let log = audit(&fixture);
    // Newest first.
    assert_eq!(
        log[0].2,
        format!("profile={id}; group=no; proxy=no; chars=0")
    );
    assert_eq!(log[1].2, "group=no; proxy=yes");
}

/// PL03: a profile's browser folder (its cookies and sessions, not encrypted by OBSYD) goes with the profile.
#[test]
fn a_deleted_profile_takes_its_browser_folder_and_a_kept_one_keeps_its_own() {
    let fixture = opened();
    let (first, second, kept) = stocked(&fixture);
    let browsers = fixture.dir().join(crate::db::BROWSER_FOLDER);
    for id in [&first, &second, &kept] {
        std::fs::create_dir_all(browsers.join(id).join("Default")).expect("creates");
    }
    let ids = vec![first.clone(), second.clone()];
    let (deleted, _) = fixture.call(|v| Ok(delete_profiles_with(v, &ids)));
    deleted.expect("runs").expect("deletes");
    assert!(!browsers.join(&first).exists());
    assert!(!browsers.join(&second).exists());
    assert!(browsers.join(&kept).join("Default").exists());
}
