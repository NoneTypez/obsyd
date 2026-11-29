//! The exchange reads and writes of the exchanges screen (E02): the list by exchange, the accounts of one exchange
//! (sub-accounts first, so a main account can go after them), the rights of a checked key and deleting an account.

use super::test_support::{add_secret, memory_database};
use super::{
    Database, DbError, ExchangeAccountsView, ExchangeKind, ExchangeOverview, ExchangeSummary,
    Exchanges, NewDepositAddress, NewExchangeAccount, NewWallet, WalletOrigin, Wallets,
};

fn account(
    exchange: &str,
    kind: ExchangeKind,
    parent: Option<&str>,
    uid: Option<&str>,
    db: &Database,
) -> NewExchangeAccount {
    NewExchangeAccount {
        exchange: exchange.to_owned(),
        kind,
        parent_id: parent.map(str::to_owned),
        label: "fictional-label".to_owned(),
        external_id: uid.map(str::to_owned),
        secret_id: Some(add_secret(db)),
        permissions: String::new(),
    }
}

fn main_account(db: &Database, exchange: &str) -> String {
    Exchanges::new(db.clone())
        .add_account(account(exchange, ExchangeKind::Main, None, None, db))
        .expect("adds")
}

fn wallet(db: &Database, address: &str) -> String {
    Wallets::new(db.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(db),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn bind(db: &Database, wallet: &str, account: &str, address: &str) {
    Exchanges::new(db.clone())
        .set_deposit_address(NewDepositAddress {
            wallet_id: wallet.to_owned(),
            exchange_account_id: account.to_owned(),
            network: "evm:1".to_owned(),
            address: address.to_owned(),
            memo: None,
        })
        .expect("binds");
}

#[test]
fn the_overview_counts_accounts_and_wallets_with_their_own_address_per_exchange() {
    let db = memory_database();
    let binance = main_account(&db, "binance");
    let sub = Exchanges::new(db.clone())
        .add_account(account(
            "binance",
            ExchangeKind::Sub,
            Some(&binance),
            Some("fictional-uid"),
            &db,
        ))
        .expect("adds a sub-account");
    main_account(&db, "okx");
    let (a, b, _) = (
        wallet(&db, "0xA1"),
        wallet(&db, "0xB2"),
        wallet(&db, "0xC3"),
    );
    bind(&db, &a, &binance, "dep-1");
    bind(&db, &a, &sub, "dep-2");
    bind(&db, &b, &sub, "dep-3");

    let overview = ExchangeOverview::new(db).read().expect("reads");
    assert_eq!(overview.wallet_count, 3);
    assert_eq!(
        overview.exchanges,
        vec![
            ExchangeSummary {
                exchange: "binance".to_owned(),
                accounts: 2,
                with_address: 2,
                usd: None,
                updated_at: None,
                down: false
            },
            ExchangeSummary {
                exchange: "okx".to_owned(),
                accounts: 1,
                with_address: 0,
                usd: None,
                updated_at: None,
                down: false
            },
        ]
    );
}

#[test]
fn an_empty_database_has_no_exchange_and_no_wallet() {
    let overview = ExchangeOverview::new(memory_database())
        .read()
        .expect("reads");
    assert!(overview.exchanges.is_empty());
    assert_eq!(overview.wallet_count, 0);
}

#[test]
fn the_accounts_of_an_exchange_come_sub_accounts_first_with_their_records() {
    let db = memory_database();
    let exchanges = Exchanges::new(db.clone());
    let main = main_account(&db, "binance");
    let sub = exchanges
        .add_account(account(
            "binance",
            ExchangeKind::Sub,
            Some(&main),
            Some("fictional-uid"),
            &db,
        ))
        .expect("adds");
    main_account(&db, "okx");
    let accounts = exchanges.accounts_of("binance").expect("reads");
    let ids: Vec<&str> = accounts.iter().map(|a| a.id.as_str()).collect();
    assert_eq!(ids, [sub.as_str(), main.as_str()]);
    assert!(accounts.iter().all(|a| a.secret_id.is_some()));
    assert!(exchanges.accounts_of("gate").expect("reads").is_empty());
}

#[test]
fn the_rights_of_a_checked_key_are_stored_on_its_account() {
    let db = memory_database();
    let exchanges = Exchanges::new(db.clone());
    let id = main_account(&db, "gate");
    exchanges
        .set_permissions(&id, "read,spot?,withdraw?")
        .expect("stores");
    let stored: String = db
        .with(|conn| {
            Ok(conn.query_row(
                "SELECT permissions FROM exchange_accounts WHERE id = ?1",
                [&id],
                |r| r.get(0),
            )?)
        })
        .expect("reads");
    assert_eq!(stored, "read,spot?,withdraw?");
    assert_eq!(
        exchanges.set_permissions("no-such-account", "read"),
        Err(DbError::NotFound)
    );
}

#[test]
fn deleting_an_account_returns_its_record_and_takes_its_addresses() {
    let db = memory_database();
    let exchanges = Exchanges::new(db.clone());
    let id = main_account(&db, "bybit");
    let w = wallet(&db, "0xA1");
    bind(&db, &w, &id, "dep-1");
    let secret = exchanges.delete_account(&id).expect("deletes");
    assert!(secret.is_some());
    assert!(exchanges.accounts_of("bybit").expect("reads").is_empty());
    assert!(exchanges.deposit_addresses(&w).expect("reads").is_empty());
    assert_eq!(exchanges.delete_account(&id), Err(DbError::NotFound));
}

fn sub_account(db: &Database, main: &str, uid: &str, label: &str) -> String {
    let mut sub = account("binance", ExchangeKind::Sub, Some(main), Some(uid), db);
    sub.label = label.to_owned();
    Exchanges::new(db.clone())
        .add_account(sub)
        .expect("adds a sub-account")
}

#[test]
fn the_card_lists_the_main_account_first_then_its_sub_accounts_with_their_wallets() {
    let db = memory_database();
    let main = main_account(&db, "binance");
    let first = sub_account(&db, &main, "fictional-uid-1", "Farm 031 deposit");
    let second = sub_account(&db, &main, "fictional-uid-2", "Farm 022 deposit");
    main_account(&db, "okx");
    Exchanges::new(db.clone())
        .set_permissions(&first, "read,spot")
        .expect("stores");
    let (a, b) = (wallet(&db, "0xA1"), wallet(&db, "0xB2"));
    bind(&db, &a, &first, "dep-1");
    bind(&db, &b, &first, "dep-2");
    bind(&db, &a, &second, "dep-3");

    let rows = ExchangeAccountsView::new(db.clone())
        .read("binance")
        .expect("reads");
    let ids: Vec<&str> = rows.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(ids, [main.as_str(), first.as_str(), second.as_str()]);
    assert_eq!(rows[0].kind, ExchangeKind::Main);
    assert_eq!(rows[0].external_id, None);
    assert_eq!(rows[0].wallets, 0);
    assert_eq!(rows[1].kind, ExchangeKind::Sub);
    assert_eq!(rows[1].label, "Farm 031 deposit");
    assert_eq!(rows[1].external_id.as_deref(), Some("fictional-uid-1"));
    assert_eq!(rows[1].permissions, "read,spot");
    assert_eq!(rows[1].wallets, 2);
    assert_eq!(rows[2].wallets, 1);
    assert!(
        ExchangeAccountsView::new(db)
            .read("gate")
            .expect("reads")
            .is_empty()
    );
}

#[test]
fn the_main_account_and_a_taken_uid_are_found_per_exchange() {
    let db = memory_database();
    let exchanges = Exchanges::new(db.clone());
    assert_eq!(exchanges.main_of("binance").expect("reads"), None);
    let main = main_account(&db, "binance");
    sub_account(&db, &main, "fictional-uid-1", "Farm");
    assert_eq!(exchanges.main_of("binance").expect("reads"), Some(main));
    assert!(
        exchanges
            .uid_taken("binance", "fictional-uid-1")
            .expect("reads")
    );
    assert!(
        !exchanges
            .uid_taken("binance", "fictional-uid-2")
            .expect("reads")
    );
    assert!(
        !exchanges
            .uid_taken("okx", "fictional-uid-1")
            .expect("reads")
    );
}

#[test]
fn an_account_takes_a_new_vault_record_and_gives_back_the_old_one() {
    let db = memory_database();
    let exchanges = Exchanges::new(db.clone());
    let id = main_account(&db, "bybit");
    let (_, old) = exchanges
        .signing_account(&id)
        .expect("reads")
        .expect("exists");
    let new = add_secret(&db);
    assert_eq!(exchanges.set_secret(&id, new).expect("swaps"), old);
    let (_, now) = exchanges
        .signing_account(&id)
        .expect("reads")
        .expect("exists");
    assert_eq!(now, Some(new));
    assert_eq!(
        exchanges.set_secret("no-such-account", new),
        Err(DbError::NotFound)
    );
}

#[test]
fn a_main_account_with_sub_accounts_is_not_deleted() {
    let db = memory_database();
    let exchanges = Exchanges::new(db.clone());
    let main = main_account(&db, "binance");
    sub_account(&db, &main, "fictional-uid-1", "Farm");
    assert!(exchanges.delete_account(&main).is_err());
    assert_eq!(exchanges.accounts_of("binance").expect("reads").len(), 2);
}

#[test]
fn the_own_exchanges_with_accounts_are_listed_once_each_by_name() {
    let db = memory_database();
    main_account(&db, "binance");
    main_account(&db, "adapter:zeta-ex");
    main_account(&db, "adapter:acme-ex");
    main_account(&db, "adapter:acme-ex");
    let own = Exchanges::new(db.clone())
        .adapter_exchanges()
        .expect("reads");
    assert_eq!(own, vec!["adapter:acme-ex", "adapter:zeta-ex"]);
}
