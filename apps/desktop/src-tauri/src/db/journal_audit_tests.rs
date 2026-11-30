//! The audit tab of the journal (L01, ADR 0094): the records of the kinds the caller names, newest first by pages
//! of their place, and the names a record's ids stand for today.

use super::test_support::{add_secret, memory_database};
use super::{
    ActivityLog, Database, ExchangeKind, Exchanges, Journal, NewExchangeAccount, NewWallet,
    WalletOrigin, Wallets,
};

const KINDS: [&str; 2] = ["wallets/reveal_key", "export/ok"];

fn audit(database: &Database) {
    let log = ActivityLog::new(database.clone());
    log.append("wallets", "reveal_key", "wallet=a; chain=evm")
        .expect("writes");
    log.append("profiles", "create", "profile=b")
        .expect("writes");
    log.append("export", "ok", "set=wallets; rows=2")
        .expect("writes");
    log.append("wallets", "reveal_key", "wallet=c; chain=evm")
        .expect("writes");
}

fn profile(database: &Database, label: &str) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO profiles (id, label) VALUES (?1, ?2)",
                (&id, label),
            )?;
            Ok(())
        })
        .expect("adds a profile");
    id
}

#[test]
fn the_audit_reads_the_named_kinds_newest_first_by_pages() {
    let database = memory_database();
    audit(&database);
    let journal = Journal::new(database);

    let first = journal.audit(&KINDS, None, 2).expect("reads");
    let rest = journal.audit(&KINDS, Some(first[1].seq), 2).expect("reads");

    let details: Vec<&str> = first
        .iter()
        .chain(&rest)
        .map(|e| e.details.as_str())
        .collect();
    assert_eq!(
        details,
        [
            "wallet=c; chain=evm",
            "set=wallets; rows=2",
            "wallet=a; chain=evm"
        ]
    );
    assert_eq!(
        (first[0].category.as_str(), first[0].action.as_str()),
        ("wallets", "reveal_key")
    );
    assert_eq!(journal.audit_count(&KINDS).expect("counts"), 3);
}

#[test]
fn a_wallet_is_named_by_its_profile_label_address_and_network() {
    let database = memory_database();
    let farm = profile(&database, "Farm 014");
    let wallet = Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: Some(farm),
            chain_key: "evm".to_owned(),
            address: format!("0x{}", "cd".repeat(20)),
            secret_id: add_secret(&database),
            origin: WalletOrigin::Generated,
            label: "Main".to_owned(),
        })
        .expect("adds");
    let journal = Journal::new(database);

    let name = journal
        .wallet_name(&wallet)
        .expect("reads")
        .expect("a wallet");

    assert_eq!(name.profile.as_deref(), Some("Farm 014"));
    assert_eq!(name.label, "Main");
    assert_eq!(name.chain, "evm");
    assert!(name.address.starts_with("0xcd"));
    assert_eq!(journal.wallet_name("gone").expect("reads"), None);
}

#[test]
fn an_account_and_an_exchange_account_are_named_by_their_owner() {
    let database = memory_database();
    let farm = profile(&database, "Farm 022");
    let account = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO profile_accounts (id, profile_id, kind, login) VALUES (?1, ?2, 'discord', 'x')",
                (&account, &farm),
            )?;
            Ok(())
        })
        .expect("adds an account");
    let exchange = Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: "bybit".to_owned(),
            kind: ExchangeKind::Main,
            parent_id: None,
            label: "main".to_owned(),
            external_id: None,
            secret_id: None,
            permissions: String::new(),
        })
        .expect("adds an exchange account");
    let journal = Journal::new(database);

    let named = journal
        .account_name(&account)
        .expect("reads")
        .expect("an account");

    assert_eq!(
        (named.profile.as_str(), named.kind.as_str()),
        ("Farm 022", "discord")
    );
    assert_eq!(
        journal.exchange_label(&exchange).expect("reads").as_deref(),
        Some("main")
    );
    assert_eq!(journal.exchange_label("gone").expect("reads"), None);
}
