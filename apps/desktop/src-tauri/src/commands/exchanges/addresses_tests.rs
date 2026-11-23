//! The deposit addresses tab (E05, ADR 0063) on a database file: the core checks the form of an address against
//! the network of its binding, refuses an address bound to another wallet (criterion 1) and names that wallet,
//! never offers a shared address, and clears an address without losing the binding.

use super::addresses::AddressSource;
use super::addresses::{
    AddressError, SetAddressRequest, clear_addresses_with, list_addresses_with, set_address_with,
};
use super::manage_tests::{audit, database};
use super::*;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::test_support::add_secret;
use crate::db::{ExchangeKind, Exchanges, NewExchangeAccount, NewWallet, WalletOrigin, Wallets};

pub(super) const EVM_A: &str = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";

pub(super) fn account(
    fixture: &Fixture,
    exchange: &str,
    parent: Option<&str>,
    label: &str,
) -> String {
    let db = database(fixture);
    Exchanges::new(db.clone())
        .add_account(NewExchangeAccount {
            exchange: exchange.to_owned(),
            kind: if parent.is_some() {
                ExchangeKind::Sub
            } else {
                ExchangeKind::Main
            },
            parent_id: parent.map(str::to_owned),
            label: label.to_owned(),
            external_id: parent.map(|_| format!("uid-{label}")),
            secret_id: Some(add_secret(&db)),
            permissions: "read".to_owned(),
        })
        .expect("adds an account")
}

pub(super) fn wallet(fixture: &Fixture, chain: &str, address: &str, label: &str) -> String {
    let db = database(fixture);
    Wallets::new(db.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: chain.to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(&db),
            origin: WalletOrigin::Generated,
            label: label.to_owned(),
        })
        .expect("adds a wallet")
}

fn request(wallet: &str, account: &str, network: &str, address: &str) -> SetAddressRequest {
    SetAddressRequest {
        wallet_id: wallet.to_owned(),
        account_id: account.to_owned(),
        network: network.to_owned(),
        address: address.to_owned(),
        memo: None,
    }
}

struct Bench {
    fixture: Fixture,
    main: String,
    sub: String,
    farm: String,
    pool: String,
}

fn bench() -> Bench {
    let fixture = opened();
    let main = account(&fixture, "binance", None, "Main account");
    let sub = account(&fixture, "binance", Some(&main), "Farm 040 deposit");
    let farm = wallet(
        &fixture,
        "evm",
        "0x0000000000000000000000000000000000000a01",
        "Farm 040 · EVM",
    );
    let pool = wallet(
        &fixture,
        "evm",
        "0x0000000000000000000000000000000000000a02",
        "",
    );
    Bench {
        fixture,
        main,
        sub,
        farm,
        pool,
    }
}

#[test]
fn an_address_is_stored_in_the_form_of_its_network_and_listed_with_its_source() {
    let b = bench();
    let lower = EVM_A.to_lowercase();
    let id = set_address_with(
        &b.fixture,
        "binance",
        request(&b.farm, &b.sub, "evm:42161", &lower),
    )
    .0
    .expect("sets");
    let list = list_addresses_with(&b.fixture, "binance").0.expect("lists");
    assert_eq!(list.rows.len(), 1);
    let row = &list.rows[0];
    assert_eq!(
        (row.id.as_str(), row.address.as_deref()),
        (id.as_str(), Some(EVM_A))
    );
    assert_eq!(
        (row.wallet.as_str(), row.account.as_str()),
        ("Farm 040 · EVM", "Farm 040 deposit")
    );
    assert_eq!(
        (row.network.as_str(), row.network_name.as_str()),
        ("evm:42161", "Arbitrum")
    );
    assert_eq!(row.source, Some(AddressSource::Manual));
    assert_eq!(list.accounts.len(), 2);
    assert_eq!(list.wallets.len(), 2);
    assert!(
        list.networks
            .iter()
            .any(|n| n.key == "ton" && n.family == "ton")
    );
    assert_eq!(
        audit(&b.fixture)[0],
        (
            "address_set".to_owned(),
            "exchange=binance; network=evm:42161; source=manual".to_owned()
        )
    );
}

#[test]
fn an_address_bound_to_another_wallet_is_refused_and_names_it() {
    let b = bench();
    set_address_with(
        &b.fixture,
        "binance",
        request(&b.farm, &b.sub, "evm:1", EVM_A),
    )
    .0
    .expect("sets");
    let refused = set_address_with(
        &b.fixture,
        "binance",
        request(&b.pool, &b.main, "evm:1", EVM_A),
    )
    .0;
    let refusal = refused.expect_err("refused");
    assert_eq!(refusal.reason, AddressError::Taken);
    assert_eq!(refusal.wallet.as_deref(), Some("Farm 040 · EVM"));
    let list = list_addresses_with(&b.fixture, "binance").0.expect("lists");
    assert_eq!(list.rows.len(), 1, "the pool wallet got nothing");
    // The same address in another network is another address.
    set_address_with(
        &b.fixture,
        "binance",
        request(&b.pool, &b.main, "evm:56", EVM_A),
    )
    .0
    .expect("sets");
}

#[test]
fn the_core_refuses_a_wrong_form_network_wallet_account_or_memo() {
    let b = bench();
    let bybit = account(&b.fixture, "bybit", None, "Main");
    let refuse = |req: SetAddressRequest| {
        set_address_with(&b.fixture, "binance", req)
            .0
            .expect_err("refused")
            .reason
    };
    assert_eq!(
        refuse(request(&b.farm, &b.sub, "evm:1", "0x123")),
        AddressError::Format
    );
    assert_eq!(
        refuse(request(&b.farm, &b.sub, "solana", EVM_A)),
        AddressError::Network
    );
    assert_eq!(
        refuse(request(&b.farm, &b.sub, "evm:31337", EVM_A)),
        AddressError::Network
    );
    assert_eq!(
        refuse(request("no-such-wallet", &b.sub, "evm:1", EVM_A)),
        AddressError::UnknownWallet
    );
    assert_eq!(
        refuse(request(&b.farm, &bybit, "evm:1", EVM_A)),
        AddressError::UnknownAccount
    );
    let mut memo = request(&b.farm, &b.sub, "evm:1", EVM_A);
    memo.memo = Some("x".repeat(65));
    assert_eq!(refuse(memo), AddressError::Memo);
    assert!(
        list_addresses_with(&b.fixture, "binance")
            .0
            .expect("lists")
            .rows
            .is_empty()
    );
}

#[test]
fn clearing_takes_the_address_and_keeps_the_wallet_waiting_on_its_account() {
    let b = bench();
    let mut req = request(
        &b.farm,
        &b.sub,
        "ton",
        "UQCUp64SJJ505dIdcgHDG1oD8JKMLXpQzu5W6lLFdQGtA8kY",
    );
    let ton = wallet(
        &b.fixture,
        "ton",
        "UQBx2Yz6K6jt5-LHl8nPWHjAhlHNsd41eBPLmrSSCaurFR02",
        "Farm 031 · TON",
    );
    req.wallet_id = ton;
    req.memo = Some(" 5092841 ".to_owned());
    let id = set_address_with(&b.fixture, "binance", req)
        .0
        .expect("sets");
    let row = list_addresses_with(&b.fixture, "binance")
        .0
        .expect("lists")
        .rows
        .remove(0);
    assert_eq!(row.memo.as_deref(), Some("5092841"));
    assert_eq!(
        clear_addresses_with(&b.fixture, "binance", vec![id.clone()]).0,
        Ok(1)
    );
    let row = list_addresses_with(&b.fixture, "binance")
        .0
        .expect("lists")
        .rows
        .remove(0);
    assert_eq!(
        (row.id, row.address, row.memo, row.source),
        (id, None, None, None)
    );
    assert_eq!(row.account, "Farm 040 deposit");
    assert_eq!(
        audit(&b.fixture)[0],
        (
            "address_clear".to_owned(),
            "exchange=binance; count=1".to_owned()
        )
    );
}

#[test]
fn an_unknown_exchange_is_invalid() {
    let fixture = opened();
    assert_eq!(
        list_addresses_with(&fixture, "kraken").0.err(),
        Some(ExchangeError::Invalid)
    );
}
