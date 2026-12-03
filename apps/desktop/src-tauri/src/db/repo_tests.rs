//! The repositories on a migrated in-memory database: what they store, and which rule they report when it is broken.

use super::test_support::{add_secret, memory_database};
use super::{
    ActivityLog, Database, DbError, ExchangeKind, Exchanges, NewDepositAddress, NewExchangeAccount,
    NewProfile, NewWallet, Profiles, Settings, Violation, WalletOrigin, Wallets,
};

fn new_wallet(db: &Database, profile: Option<&str>, chain: &str, address: &str) -> NewWallet {
    NewWallet {
        profile_id: profile.map(str::to_owned),
        chain_key: chain.to_owned(),
        address: address.to_owned(),
        secret_id: add_secret(db),
        origin: WalletOrigin::Generated,
        label: String::new(),
    }
}

fn new_profile(label: &str) -> NewProfile {
    NewProfile {
        label: label.to_owned(),
        group_id: None,
        proxy_id: None,
        notes: String::new(),
    }
}

#[test]
fn settings_are_read_back_and_overwritten() {
    let settings = Settings::new(memory_database());
    assert_eq!(settings.get("language"), Ok(None));
    settings.set("language", "en").expect("sets");
    assert_eq!(settings.get("language"), Ok(Some("en".to_owned())));
    settings.set("language", "ru").expect("overwrites");
    assert_eq!(settings.get("language"), Ok(Some("ru".to_owned())));
}

#[test]
fn a_removed_setting_reads_as_none_and_removing_twice_is_fine() {
    let settings = Settings::new(memory_database());
    settings.set("dashboard.layout", "[]").expect("sets");
    settings.remove("dashboard.layout").expect("removes");
    assert_eq!(settings.get("dashboard.layout"), Ok(None));
    settings
        .remove("dashboard.layout")
        .expect("removes nothing");
}

#[test]
fn the_activity_log_lists_the_newest_entries_first() {
    let log = ActivityLog::new(memory_database());
    for action in ["one", "two", "three"] {
        let id = log
            .append("security", action, "fictional details")
            .expect("appends");
        assert_eq!(id.len(), 36);
    }
    let latest = log.recent(2).expect("reads");
    assert_eq!(latest.len(), 2);
    assert_eq!(latest[0].action, "three");
    assert_eq!(latest[1].action, "two");
    assert!(latest[0].ts.ends_with('Z') && latest[0].category == "security");
}

#[test]
fn profiles_and_groups_are_stored_and_a_group_name_is_unique() {
    let profiles = Profiles::new(memory_database());
    let group = profiles.create_group("fictional-group").expect("creates");
    assert_eq!(
        profiles.create_group("fictional-group"),
        Err(DbError::Violation(Violation::GroupNameTaken))
    );
    let id = profiles
        .create(NewProfile {
            group_id: Some(group.clone()),
            notes: "fictional notes".to_owned(),
            ..new_profile("fictional-profile")
        })
        .expect("creates");
    let stored = profiles.get(&id).expect("reads");
    assert_eq!(stored.label, "fictional-profile");
    assert_eq!(stored.group_id, Some(group));
    assert_eq!(profiles.list().expect("lists").len(), 1);
    assert_eq!(
        profiles.get("00000000-0000-4000-8000-00000000dead"),
        Err(DbError::NotFound)
    );
    profiles.delete(&id).expect("deletes");
    assert_eq!(profiles.delete(&id), Err(DbError::NotFound));
}

#[test]
fn wallets_report_the_rule_they_break() {
    let db = memory_database();
    let profiles = Profiles::new(db.clone());
    let wallets = Wallets::new(db.clone());
    let first = profiles.create(new_profile("first")).expect("creates");
    let second = profiles.create(new_profile("second")).expect("creates");

    wallets
        .insert(new_wallet(&db, Some(&first), "ethereum", "fictional-a"))
        .expect("inserts");
    let same_profile = wallets.insert(new_wallet(&db, Some(&first), "ethereum", "fictional-b"));
    assert_eq!(
        same_profile,
        Err(DbError::Violation(Violation::ProfileChainTaken))
    );
    let same_address = wallets.insert(new_wallet(&db, Some(&second), "ethereum", "fictional-a"));
    assert_eq!(
        same_address,
        Err(DbError::Violation(Violation::AddressTaken))
    );
    let no_secret = NewWallet {
        secret_id: crate::vault::SecretId(9999),
        ..new_wallet(&db, None, "ethereum", "fictional-c")
    };
    assert_eq!(
        wallets.insert(no_secret),
        Err(DbError::Violation(Violation::ForeignKey))
    );
}

#[test]
fn a_pool_wallet_is_given_to_a_profile_once_per_network_and_survives_the_profile() {
    let db = memory_database();
    let profiles = Profiles::new(db.clone());
    let wallets = Wallets::new(db.clone());
    let profile = profiles
        .create(new_profile("fictional-profile"))
        .expect("creates");
    let a = wallets
        .insert(new_wallet(&db, None, "ethereum", "fictional-a"))
        .expect("inserts");
    let b = wallets
        .insert(new_wallet(&db, None, "ethereum", "fictional-b"))
        .expect("inserts");
    let other = wallets
        .insert(new_wallet(&db, None, "base", "fictional-c"))
        .expect("inserts");

    wallets.assign(&a, Some(&profile)).expect("assigns");
    assert_eq!(
        wallets.assign(&b, Some(&profile)),
        Err(DbError::Violation(Violation::ProfileChainTaken))
    );
    wallets
        .assign(&other, Some(&profile))
        .expect("another network is fine");
    assert_eq!(wallets.of_profile(&profile).expect("lists").len(), 2);

    profiles.delete(&profile).expect("deletes the profile");
    let kept = wallets.get(&a).expect("the wallet is still there");
    assert_eq!(kept.profile_id, None);
    assert_eq!(
        wallets.assign("00000000-0000-4000-8000-00000000dead", None),
        Err(DbError::NotFound)
    );
    let found = wallets.find("ethereum", "fictional-a").expect("finds");
    assert_eq!(found.map(|w| w.id), Some(a));
    assert_eq!(wallets.list().expect("lists").len(), 3);
}

/// A main account with a sub-account of the same exchange; returns both ids.
fn main_and_sub(db: &Database, exchanges: &Exchanges) -> (String, String) {
    let account = |kind, parent_id, external_id: Option<&str>, secret| NewExchangeAccount {
        exchange: "alpha".to_owned(),
        kind,
        parent_id,
        label: "fictional-label".to_owned(),
        external_id: external_id.map(str::to_owned),
        secret_id: secret,
        permissions: String::new(),
    };
    let main = exchanges
        .add_account(account(
            ExchangeKind::Main,
            None,
            None,
            Some(add_secret(db)),
        ))
        .expect("adds the main account");
    let sub = exchanges
        .add_account(account(
            ExchangeKind::Sub,
            Some(main.clone()),
            Some("fictional-uid"),
            None,
        ))
        .expect("adds the sub-account");
    let orphan = exchanges.add_account(account(ExchangeKind::Sub, None, None, None));
    assert_eq!(orphan, Err(DbError::Violation(Violation::Other)));
    (main, sub)
}

fn deposit(wallet: &str, account: &str, address: &str, memo: Option<&str>) -> NewDepositAddress {
    NewDepositAddress {
        wallet_id: wallet.to_owned(),
        exchange_account_id: account.to_owned(),
        network: "ethereum".to_owned(),
        address: address.to_owned(),
        memo: memo.map(str::to_owned),
    }
}

#[test]
fn deposit_addresses_are_never_shared_between_wallets() {
    let db = memory_database();
    let wallets = Wallets::new(db.clone());
    let exchanges = Exchanges::new(db.clone());
    let (main, sub) = main_and_sub(&db, &exchanges);
    let w1 = wallets
        .insert(new_wallet(&db, None, "ethereum", "fictional-a"))
        .expect("inserts");
    let w2 = wallets
        .insert(new_wallet(&db, None, "ethereum", "fictional-b"))
        .expect("inserts");

    exchanges
        .set_deposit_address(deposit(&w1, &sub, "fictional-deposit", None))
        .expect("sets");
    let shared = exchanges.set_deposit_address(deposit(&w2, &main, "fictional-deposit", Some("7")));
    assert_eq!(
        shared,
        Err(DbError::Violation(Violation::ExchangeAddressShared))
    );
    assert_eq!(
        exchanges.owner_of("ethereum", "fictional-deposit"),
        Ok(Some(w1.clone()))
    );
    assert_eq!(exchanges.owner_of("ethereum", "fictional-other"), Ok(None));
    assert_eq!(exchanges.deposit_addresses(&w1).expect("lists").len(), 1);
    assert!(exchanges.deposit_addresses(&w2).expect("lists").is_empty());
}

#[test]
fn a_locked_database_stops_every_repository() {
    let db = Database::new();
    assert_eq!(
        Settings::new(db.clone()).get("language"),
        Err(DbError::Closed)
    );
    assert_eq!(Profiles::new(db.clone()).list(), Err(DbError::Closed));
    assert_eq!(Wallets::new(db).list(), Err(DbError::Closed));
}

#[test]
fn a_batch_keeps_its_writes_only_when_committed() {
    let database = memory_database();
    let settings = Settings::new(database.clone());
    let batch = database.begin_batch().expect("begins");
    settings.set("fictional", "dropped").expect("writes inside");
    drop(batch);
    assert_eq!(settings.get("fictional"), Ok(None));
    let batch = database.begin_batch().expect("begins again");
    settings.set("fictional", "kept").expect("writes inside");
    batch.commit().expect("commits");
    assert_eq!(settings.get("fictional"), Ok(Some("kept".to_owned())));
}

#[test]
fn a_deleted_wallet_is_gone_and_its_secret_waits_for_the_vault() {
    let db = memory_database();
    let wallets = Wallets::new(db.clone());
    let wallet = new_wallet(&db, None, "evm", "fictional-a");
    let secret = wallet.secret_id;
    let id = wallets.insert(wallet).expect("inserts");

    wallets.delete(&id).expect("deletes");
    assert_eq!(wallets.get(&id).err(), Some(DbError::NotFound));
    assert_eq!(wallets.delete(&id), Err(DbError::NotFound));
    let left: i64 = db
        .with(|conn| {
            Ok(conn.query_row(
                "SELECT count(*) FROM secrets WHERE id = ?1",
                [secret.0],
                |row| row.get(0),
            )?)
        })
        .expect("counts");
    assert_eq!(left, 1, "the vault deletes the record itself");
}
