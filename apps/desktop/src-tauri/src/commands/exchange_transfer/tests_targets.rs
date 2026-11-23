//! The exchange submenus of a wallet row menu (W09): which exchanges the chosen wallets can deposit to or be
//! paid from. A deposit counts only a wallet's own address (criterion 2: a bound wallet without an address, or
//! an address of another wallet on the same account, is not one); a withdrawal needs no deposit address.

use super::testing::Bench;
use super::*;
use crate::db::{Binding, DepositAddresses, ExchangeBalances};

fn targets(bench: &Bench, wallets: &[&str]) -> TransferTargets {
    let ids: Vec<String> = wallets.iter().map(|id| (*id).to_owned()).collect();
    targets_with(&bench.fixture, &ids).0.expect("targets")
}

fn of<'a>(rows: &'a [TransferTarget], exchange: &str) -> &'a TransferTarget {
    rows.iter().find(|row| row.id == exchange).expect("listed")
}

fn all(bench: &Bench) -> Vec<&str> {
    bench.wallets.iter().map(String::as_str).collect()
}

#[test]
fn every_exchange_is_listed_and_one_without_accounts_is_not_connected() {
    let bench = Bench::new();
    let found = targets(&bench, &[bench.wallets[0].as_str()]);
    let order = [
        "binance", "bybit", "okx", "kucoin", "gate", "mexc", "bingx", "htx",
    ];
    for rows in [&found.deposit, &found.withdraw] {
        let ids: Vec<&str> = rows.iter().map(|row| row.id.as_str()).collect();
        assert_eq!(ids, order);
        assert_eq!(of(rows, "binance").name, "Binance");
        assert_eq!(of(rows, "binance").state, TargetState::Ok);
        for id in &order[1..] {
            let row = of(rows, id);
            assert_eq!(
                (row.state, row.missing),
                (TargetState::NotConnected, 0),
                "{id}"
            );
        }
    }
}

#[test]
fn a_deposit_counts_the_wallets_without_their_own_address() {
    let bench = Bench::new();
    let found = targets(&bench, &all(&bench));
    let deposit = of(&found.deposit, "binance");
    assert_eq!((deposit.state, deposit.missing), (TargetState::Ok, 1));
    // The exchange pays to the wallet's own address: a deposit address has nothing to do with it.
    let withdraw = of(&found.withdraw, "binance");
    assert_eq!((withdraw.state, withdraw.missing), (TargetState::Ok, 0));
}

#[test]
fn a_bound_wallet_without_an_address_has_none_whatever_other_wallets_have_there() {
    let bench = Bench::new();
    let third = bench.wallets[2].as_str();
    // The third wallet waits on the account where the second one has its address: that address is not its own.
    DepositAddresses::new(bench.database.clone())
        .bind(&Binding {
            wallet_id: third.to_owned(),
            account_id: bench.main.clone(),
            network: testing::ETHEREUM.to_owned(),
        })
        .expect("binds");
    let found = targets(&bench, &[third]);
    let deposit = of(&found.deposit, "binance");
    assert_eq!(
        (deposit.state, deposit.missing),
        (TargetState::NoAddress, 1)
    );
    assert_eq!(of(&found.withdraw, "binance").state, TargetState::Ok);
}

#[test]
fn an_exchange_where_no_chosen_wallet_has_an_address_takes_no_deposit_but_pays_out() {
    let bench = Bench::new();
    bench.connect("okx");
    let found = targets(&bench, &all(&bench));
    let deposit = of(&found.deposit, "okx");
    assert_eq!(
        (deposit.state, deposit.missing),
        (TargetState::NoAddress, 3)
    );
    let withdraw = of(&found.withdraw, "okx");
    assert_eq!((withdraw.state, withdraw.missing), (TargetState::Ok, 0));
}

#[test]
fn an_exchange_that_does_not_answer_takes_deposits_and_pays_nothing() {
    let bench = Bench::new();
    ExchangeBalances::new(bench.database.clone())
        .mark_failed(&bench.main, "2026-11-23T11:00:00Z")
        .expect("marks");
    let found = targets(&bench, &all(&bench));
    assert_eq!(of(&found.deposit, "binance").state, TargetState::Ok);
    let withdraw = of(&found.withdraw, "binance");
    assert_eq!(
        (withdraw.state, withdraw.missing),
        (TargetState::NotResponding, 0)
    );
}

#[test]
fn an_exchange_without_withdrawals_in_the_core_pays_nothing() {
    let bench = Bench::new();
    let before = targets(&bench, &all(&bench));
    assert_eq!(of(&before.withdraw, "htx").state, TargetState::NotConnected);
    bench.connect("htx");
    let found = targets(&bench, &all(&bench));
    assert_eq!(of(&found.withdraw, "htx").state, TargetState::Unsupported);
    assert_eq!(of(&found.deposit, "htx").state, TargetState::NoAddress);
}

#[test]
fn a_wallet_named_twice_counts_once_and_no_wallets_miss_nothing() {
    let bench = Bench::new();
    let third = bench.wallets[2].as_str();
    let first = bench.wallets[0].as_str();
    let found = targets(&bench, &[third, first, third]);
    assert_eq!(of(&found.deposit, "binance").missing, 1);
    let none = targets(&bench, &[]);
    let deposit = of(&none.deposit, "binance");
    assert_eq!((deposit.state, deposit.missing), (TargetState::Ok, 0));
}

#[test]
fn an_unknown_wallet_and_a_locked_vault_are_refused() {
    let bench = Bench::new();
    let unknown = vec!["no-such-wallet".to_owned()];
    assert_eq!(
        targets_with(&bench.fixture, &unknown).0,
        Err(ExchangeTransferError::UnknownWallet)
    );
    bench
        .fixture
        .call(|v| {
            v.lock();
            Ok(())
        })
        .0
        .expect("locks");
    let ids = vec![bench.wallets[0].clone()];
    assert_eq!(
        targets_with(&bench.fixture, &ids).0,
        Err(ExchangeTransferError::Locked)
    );
}
