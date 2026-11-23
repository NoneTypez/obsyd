//! A deposit to an exchange (EX-08, E06): a transfer of W07 from the wallet to its own deposit address on the
//! exchange, signed by the real run book. A wallet without an address of its own is refused and never gets the
//! address of another wallet (the hard rule: a shared address is never substituted).

use super::*;
use crate::commands::test_fixture::Fixture;
use crate::commands::transfer::tests::setup;
use crate::commands::transfer::tests_send::node;
use crate::db::test_support::add_secret;
use crate::db::{
    ActivityLog, AddressSource, Binding, Database, DepositAddresses, ExchangeKind, Exchanges,
    NewAddress, NewExchangeAccount, NewWallet, Runs, WalletOrigin, Wallets,
};
use crate::runs::RunBook;
use crate::vault::{Clock, SystemClock};

const NOW: &dyn Fn() -> u64 = &|| SystemClock.now_ms();
const OWN: &str = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const OTHER: &str = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
const SUB: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

fn database(fixture: &Fixture) -> Database {
    fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

fn account(database: &Database, parent: Option<&str>) -> String {
    Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: "binance".to_owned(),
            kind: if parent.is_some() {
                ExchangeKind::Sub
            } else {
                ExchangeKind::Main
            },
            parent_id: parent.map(str::to_owned),
            label: "account".to_owned(),
            external_id: parent.map(|_| "48211502".to_owned()),
            secret_id: Some(add_secret(database)),
            permissions: "read".to_owned(),
        })
        .expect("adds an account")
}

fn bind(
    database: &Database,
    wallet: &str,
    account: &str,
    network: &str,
    to: &str,
    memo: Option<&str>,
) {
    let binding = Binding {
        wallet_id: wallet.to_owned(),
        account_id: account.to_owned(),
        network: network.to_owned(),
    };
    let address = NewAddress {
        address: to.to_owned(),
        memo: memo.map(str::to_owned),
        source: AddressSource::Manual,
    };
    DepositAddresses::new(database.clone())
        .set(&binding, &address)
        .expect("sets an address");
}

fn request(wallet: &str, network: &str) -> DepositRequest {
    DepositRequest {
        wallet_id: wallet.to_owned(),
        exchange: "binance".to_owned(),
        network: network.to_owned(),
        asset: "ETH".to_owned(),
        amount: "0.40".to_owned(),
    }
}

#[test]
fn a_deposit_is_a_transfer_to_the_wallets_own_address_on_the_exchange() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let main = account(&database, None);
    bind(&database, &wallet, &main, "evm:1", OWN, None);
    let book = RunBook::default();
    let node = node(&book, &database);
    let sent = deposit_with(&fixture, &book, &node, &request(&wallet, "evm:1"), NOW)
        .0
        .expect("sends");
    assert!(sent.hash.starts_with("0x"));
    let call = node.calls.borrow()[0].clone();
    assert_eq!(call.recipient, OWN);
    let run = node.runs.borrow()[0].run_id.clone();
    let allow = Runs::new(database.clone())
        .allow_list(&run)
        .expect("allow list");
    assert_eq!(allow.len(), 1, "only the deposit address");
    assert_eq!(allow[0].address, OWN);
    let audit = ActivityLog::new(database)
        .recent(1)
        .expect("reads")
        .remove(0);
    assert_eq!(
        (
            audit.category.as_str(),
            audit.action.as_str(),
            audit.details.as_str()
        ),
        (
            "exchanges",
            "deposit",
            "exchange=binance; network=evm:1; asset=ETH; result=sent"
        )
    );
}

#[test]
fn a_wallet_without_its_own_address_never_gets_another_wallets() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let main = account(&database, None);
    let neighbour = Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: SUB.to_owned(),
            secret_id: add_secret(&database),
            origin: WalletOrigin::Generated,
            label: "neighbour".to_owned(),
        })
        .expect("adds a wallet");
    // Another wallet has an address on the same account and network; ours has one in another network only.
    bind(&database, &neighbour, &main, "evm:1", OTHER, None);
    bind(&database, &wallet, &main, "evm:42161", OWN, None);
    let book = RunBook::default();
    let node = node(&book, &database);
    let result = deposit_with(&fixture, &book, &node, &request(&wallet, "evm:1"), NOW).0;
    assert_eq!(result, Err(ExchangeTransferError::NoAddress));
    assert!(node.calls.borrow().is_empty(), "nothing is sent");
    assert_eq!(book.active_count(), 0);
}

#[test]
fn the_address_on_the_main_account_goes_before_one_on_a_sub_account() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let main = account(&database, None);
    let sub = account(&database, Some(&main));
    bind(&database, &wallet, &sub, "evm:1", SUB, None);
    bind(&database, &wallet, &main, "evm:1", OWN, None);
    let book = RunBook::default();
    let node = node(&book, &database);
    deposit_with(&fixture, &book, &node, &request(&wallet, "evm:1"), NOW)
        .0
        .expect("sends");
    assert_eq!(node.calls.borrow()[0].recipient, OWN);
}

#[test]
fn an_address_that_needs_a_memo_and_an_unknown_exchange_are_refused() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let main = account(&database, None);
    bind(&database, &wallet, &main, "evm:1", OWN, Some("7"));
    let book = RunBook::default();
    let node = node(&book, &database);
    let with_memo = deposit_with(&fixture, &book, &node, &request(&wallet, "evm:1"), NOW).0;
    assert_eq!(with_memo, Err(ExchangeTransferError::Unsupported));
    let mut elsewhere = request(&wallet, "evm:1");
    elsewhere.exchange = "kraken".to_owned();
    let unknown = deposit_with(&fixture, &book, &node, &elsewhere, NOW).0;
    assert_eq!(unknown, Err(ExchangeTransferError::UnknownExchange));
    assert!(node.calls.borrow().is_empty());
}
