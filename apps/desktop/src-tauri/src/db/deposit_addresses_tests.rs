//! Deposit addresses of wallets on one exchange (E05, ADR 0063): a binding of a wallet to an account in a network,
//! with an address or still waiting for one. One address belongs to one wallet; clearing keeps the binding.

use super::test_support::{add_secret, memory_database};
use super::{
    AddressSource, Binding, Database, DbError, DepositAddresses, ExchangeKind, ExchangeOverview,
    Exchanges, NewAddress, NewExchangeAccount, NewWallet, Violation, WalletOrigin, Wallets,
};

fn account(
    db: &Database,
    exchange: &str,
    kind: ExchangeKind,
    parent: Option<&str>,
    label: &str,
) -> String {
    Exchanges::new(db.clone())
        .add_account(NewExchangeAccount {
            exchange: exchange.to_owned(),
            kind,
            parent_id: parent.map(str::to_owned),
            label: label.to_owned(),
            external_id: None,
            secret_id: Some(add_secret(db)),
            permissions: String::new(),
        })
        .expect("adds an account")
}

fn wallet(db: &Database, chain: &str, address: &str, label: &str) -> String {
    Wallets::new(db.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: chain.to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(db),
            origin: WalletOrigin::Generated,
            label: label.to_owned(),
        })
        .expect("adds a wallet")
}

fn binding(wallet: &str, account: &str, network: &str) -> Binding {
    Binding {
        wallet_id: wallet.to_owned(),
        account_id: account.to_owned(),
        network: network.to_owned(),
    }
}

fn address(text: &str, source: AddressSource) -> NewAddress {
    NewAddress {
        address: text.to_owned(),
        memo: None,
        source,
    }
}

struct Bench {
    db: Database,
    repo: DepositAddresses,
    main: String,
    sub: String,
    w1: String,
    w2: String,
}

fn bench() -> Bench {
    let db = memory_database();
    let main = account(&db, "binance", ExchangeKind::Main, None, "Main account");
    let sub = account(
        &db,
        "binance",
        ExchangeKind::Sub,
        Some(&main),
        "Farm 040 deposit",
    );
    let w1 = wallet(
        &db,
        "evm",
        "0xF1C710aa00000000000000000000000000000001",
        "Farm 040 · EVM",
    );
    let w2 = wallet(&db, "evm", "0xF1C710aa00000000000000000000000000000002", "");
    Bench {
        repo: DepositAddresses::new(db.clone()),
        db,
        main,
        sub,
        w1,
        w2,
    }
}

#[test]
fn a_binding_waits_without_an_address_and_lists_after_the_addressed_rows() {
    let b = bench();
    b.repo
        .bind(&binding(&b.w1, &b.sub, "evm:42161"))
        .expect("binds");
    b.repo
        .set(
            &binding(&b.w2, &b.main, "evm:1"),
            &address("0xfictional-a", AddressSource::Csv),
        )
        .expect("sets");
    let rows = b.repo.list("binance").expect("lists");
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0].address.as_deref(), Some("0xfictional-a"));
    assert_eq!(rows[0].source, Some(AddressSource::Csv));
    assert_eq!(rows[0].wallet_label, "");
    assert_eq!(
        rows[0].wallet_address,
        "0xF1C710aa00000000000000000000000000000002"
    );
    assert_eq!(rows[0].account_label, "Main account");
    assert_eq!(rows[1].address, None);
    assert_eq!(rows[1].source, None);
    assert_eq!(rows[1].wallet_label, "Farm 040 · EVM");
    assert_eq!(rows[1].wallet_chain, "evm");
    assert_eq!(rows[1].network, "evm:42161");
    assert!(b.repo.list("bybit").expect("lists").is_empty());
}

#[test]
fn setting_again_replaces_the_address_of_the_same_binding() {
    let b = bench();
    let pair = binding(&b.w1, &b.sub, "evm:42161");
    let first = b.repo.bind(&pair).expect("binds");
    let second = b
        .repo
        .set(
            &pair,
            &NewAddress {
                address: "0xfictional-b".into(),
                memo: Some("7".into()),
                source: AddressSource::Manual,
            },
        )
        .expect("sets");
    let third = b
        .repo
        .set(&pair, &address("0xfictional-c", AddressSource::Api))
        .expect("replaces");
    assert_eq!(second, first);
    assert_eq!(third, first);
    let rows = b.repo.list("binance").expect("lists");
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].address.as_deref(), Some("0xfictional-c"));
    assert_eq!(rows[0].memo, None);
    assert_eq!(rows[0].source, Some(AddressSource::Api));
    assert_eq!(
        b.repo.bind(&pair).expect("binds again"),
        first,
        "binding again keeps the address"
    );
    assert_eq!(
        b.repo.list("binance").expect("lists")[0].address.as_deref(),
        Some("0xfictional-c")
    );
}

#[test]
fn an_address_of_another_wallet_is_refused_and_its_owner_named() {
    let b = bench();
    b.repo
        .set(
            &binding(&b.w1, &b.sub, "evm:1"),
            &address("0xfictional-shared", AddressSource::Manual),
        )
        .expect("sets");
    let refused = b.repo.set(
        &binding(&b.w2, &b.main, "evm:1"),
        &address("0xfictional-shared", AddressSource::Csv),
    );
    assert_eq!(
        refused,
        Err(DbError::Violation(Violation::ExchangeAddressShared))
    );
    assert_eq!(
        b.repo.owner_of("evm:1", "0xfictional-shared"),
        Ok(Some(b.w1.clone()))
    );
    assert_eq!(b.repo.owner_of("evm:1", "0xfictional-free"), Ok(None));
    assert_eq!(
        b.repo.list("binance").expect("lists").len(),
        1,
        "nothing was written"
    );
}

#[test]
fn clearing_keeps_the_binding_and_touches_only_this_exchange() {
    let b = bench();
    let bybit = account(&b.db, "bybit", ExchangeKind::Main, None, "Main");
    let here = b
        .repo
        .set(
            &binding(&b.w1, &b.sub, "evm:1"),
            &address("0xfictional-1", AddressSource::Api),
        )
        .expect("sets");
    let there = b
        .repo
        .set(
            &binding(&b.w1, &bybit, "evm:1"),
            &address("0xfictional-2", AddressSource::Api),
        )
        .expect("sets");
    assert_eq!(
        b.repo.clear("binance", &[here.clone(), there.clone()]),
        Ok(1)
    );
    let rows = b.repo.list("binance").expect("lists");
    assert_eq!(
        (
            rows[0].id.as_str(),
            rows[0].address.as_deref(),
            rows[0].source
        ),
        (here.as_str(), None, None)
    );
    assert_eq!(
        b.repo.list("bybit").expect("lists")[0].address.as_deref(),
        Some("0xfictional-2")
    );
}

#[test]
fn waiting_bindings_are_grouped_by_account_and_network() {
    let b = bench();
    b.repo
        .bind(&binding(&b.w1, &b.sub, "evm:1"))
        .expect("binds");
    b.repo
        .bind(&binding(&b.w2, &b.sub, "evm:1"))
        .expect("binds");
    b.repo
        .set(
            &binding(&b.w1, &b.main, "evm:1"),
            &address("0xfictional-3", AddressSource::Manual),
        )
        .expect("sets");
    let waiting = b.repo.waiting("binance").expect("reads");
    assert_eq!(waiting.len(), 2);
    assert!(
        waiting
            .iter()
            .all(|w| w.account_id == b.sub && w.network == "evm:1")
    );
}

#[test]
fn only_wallets_with_an_address_count_as_covered() {
    let b = bench();
    b.repo
        .bind(&binding(&b.w1, &b.sub, "evm:1"))
        .expect("binds");
    b.repo
        .set(
            &binding(&b.w2, &b.sub, "evm:1"),
            &address("0xfictional-4", AddressSource::Manual),
        )
        .expect("sets");
    let counts = ExchangeOverview::new(b.db.clone()).read().expect("reads");
    assert_eq!(counts.exchanges[0].with_address, 1);
}
