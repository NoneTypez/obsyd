//! Runs of withdrawals (E06, ADR 0065): a permit names every withdrawal the core may sign, each to a wallet of
//! the database; a withdrawal is signed once, exactly as permitted, and nothing else gets through.

use super::testing::Bench;
use super::withdrawals::{Payout, PermittedWithdrawal, WithdrawEnd};
use super::*;
use crate::db::{AllowKind, RunStatus, Runs, Wallet, Wallets};
use crate::signer::exchange::{Decimal, ExchangeId, SignError, WithdrawSpec};

const ARBITRUM: &str = "evm:42161";
pub(super) const FIRST: &str = "native-ethereum";
pub(super) const SECOND: &str = "native-large-value";

fn wallet(bench: &Bench, name: &str) -> Wallet {
    Wallets::new(bench.database.clone())
        .get(&bench.wallet(name))
        .expect("a wallet")
}

fn payout(account: &str, exchange: ExchangeId, amount: &str, id: Option<&str>) -> Payout {
    Payout {
        account: account.to_owned(),
        exchange,
        coin: "ETH".to_owned(),
        network: ARBITRUM.to_owned(),
        amount: Decimal::parse(amount).expect("amount"),
        client_id: id.map(str::to_owned),
    }
}

fn permitted(
    bench: &Bench,
    account: &str,
    name: &str,
    amount: &str,
    id: &str,
) -> PermittedWithdrawal {
    let payout = payout(account, ExchangeId::Binance, amount, Some(id));
    PermittedWithdrawal::to_wallet(&wallet(bench, name), payout).expect("a wallet of the network")
}

pub(super) fn two_withdrawals(bench: &Bench) -> String {
    let withdrawals = vec![
        permitted(bench, "acc-1", FIRST, "0.25", "w1"),
        permitted(bench, "acc-1", SECOND, "0.5", "w2"),
    ];
    bench
        .book
        .approve_withdrawals(&bench.database, withdrawals, bench.now())
        .expect("approves")
}

pub(super) fn spec(
    bench: &Bench,
    name: &str,
    chain: &str,
    amount: &str,
    id: Option<&str>,
) -> WithdrawSpec {
    WithdrawSpec {
        coin: "ETH".to_owned(),
        chain: chain.to_owned(),
        address: wallet(bench, name).address,
        amount: Decimal::parse(amount).expect("amount"),
        client_id: id.map(str::to_owned),
    }
}

pub(super) fn admit(
    bench: &Bench,
    run: &str,
    account: &str,
    spec: &WithdrawSpec,
) -> Result<(), SignError> {
    bench.book.admit_withdrawal(
        &bench.database,
        run,
        account,
        ExchangeId::Binance,
        spec,
        bench.now(),
    )
}

#[test]
fn a_permitted_withdrawal_is_admitted_once_and_counted() {
    let bench = Bench::new();
    let run = two_withdrawals(&bench);
    let first = spec(&bench, FIRST, "ARBITRUM", "0.250", Some("w1"));
    assert_eq!(admit(&bench, &run, "acc-1", &first), Ok(()));
    assert_eq!(
        admit(&bench, &run, "acc-1", &first),
        Err(SignError::WithdrawalMismatch),
        "signed once"
    );
    assert_eq!(bench.book.tally(&run).expect("goes on").actions(), 1);
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Running);
    assert_eq!((record.actions_done, record.max_actions), (1, 2));
}

#[test]
fn anything_but_a_permitted_withdrawal_is_refused() {
    let bench = Bench::new();
    let run = two_withdrawals(&bench);
    let mismatch = Err(SignError::WithdrawalMismatch);
    let good = spec(&bench, FIRST, "ARBITRUM", "0.25", Some("w1"));
    let other_wallet = "token-transfer-arbitrum";
    let changed = [
        // To a wallet of the database the run does not name.
        spec(&bench, other_wallet, "ARBITRUM", "0.25", Some("w1")),
        // The amount and the id of one withdrawal, the address of the other.
        spec(&bench, SECOND, "ARBITRUM", "0.25", Some("w1")),
        spec(&bench, FIRST, "ARBITRUM", "0.26", Some("w1")),
        spec(&bench, FIRST, "ARBITRUM", "0.25", Some("w2")),
        spec(&bench, FIRST, "ARBITRUM", "0.25", None),
        // Another network: Ethereum, and a name the core does not know.
        spec(&bench, FIRST, "ETH", "0.25", Some("w1")),
        spec(&bench, FIRST, "ARBITRUM-NOVA", "0.25", Some("w1")),
        WithdrawSpec {
            coin: "USDC".to_owned(),
            ..good.clone()
        },
        WithdrawSpec {
            address: good.address.to_lowercase(),
            ..good.clone()
        },
    ];
    for (at, spec) in changed.iter().enumerate() {
        assert_eq!(admit(&bench, &run, "acc-1", spec), mismatch, "change {at}");
    }
    let other_exchange = bench.book.admit_withdrawal(
        &bench.database,
        &run,
        "acc-1",
        ExchangeId::Okx,
        &good,
        bench.now(),
    );
    assert_eq!(other_exchange, mismatch);
    assert_eq!(
        admit(&bench, &run, "acc-9", &good),
        Err(SignError::RunNotAllowed),
        "an account outside the run"
    );
    assert_eq!(
        admit(&bench, "no-such-run", "acc-1", &good),
        Err(SignError::RunNotAllowed)
    );
    assert_eq!(bench.book.tally(&run).expect("goes on").actions(), 0);
    assert_eq!(admit(&bench, &run, "acc-1", &good), Ok(()), "still good");
}

#[test]
fn the_network_may_carry_any_name_the_core_knows_for_it() {
    for chain in ["ARBITRUM", "ARBI", "ETH-Arbitrum One", "arbitrum", "ARBEVM"] {
        let bench = Bench::new();
        let run = two_withdrawals(&bench);
        let named = spec(&bench, FIRST, chain, "0.25", Some("w1"));
        assert_eq!(admit(&bench, &run, "acc-1", &named), Ok(()), "{chain}");
    }
}

#[test]
fn an_exchange_without_ids_permits_a_withdrawal_without_one() {
    let bench = Bench::new();
    let payout = payout("acc-1", ExchangeId::Kucoin, "0.25", None);
    let permitted =
        PermittedWithdrawal::to_wallet(&wallet(&bench, FIRST), payout).expect("permitted");
    let run = bench
        .book
        .approve_withdrawals(&bench.database, vec![permitted], bench.now())
        .expect("approves");
    let admit = |spec: &WithdrawSpec| {
        bench.book.admit_withdrawal(
            &bench.database,
            &run,
            "acc-1",
            ExchangeId::Kucoin,
            spec,
            bench.now(),
        )
    };
    let with_id = spec(&bench, FIRST, "arbitrum", "0.25", Some("w1"));
    assert_eq!(admit(&with_id), Err(SignError::WithdrawalMismatch));
    assert_eq!(
        admit(&spec(&bench, FIRST, "arbitrum", "0.25", None)),
        Ok(())
    );
}

#[test]
fn only_a_wallet_of_the_network_can_be_paid() {
    let bench = Bench::new();
    let evm = wallet(&bench, FIRST);
    let to = |network: &str| {
        let mut payout = payout("acc-1", ExchangeId::Binance, "1", Some("w1"));
        payout.network = network.to_owned();
        PermittedWithdrawal::to_wallet(&evm, payout).is_some()
    };
    assert!(to("evm:42161"));
    assert!(to("evm:1"));
    assert!(!to("solana"), "another family of addresses");
    assert!(!to("bitcoin"));
    assert!(!to("evm:137"), "a network no exchange name is known for");
    assert!(!to(""));
}

#[test]
fn the_run_names_its_recipients() {
    let bench = Bench::new();
    let run = two_withdrawals(&bench);
    let runs = Runs::new(bench.database.clone());
    let mut wallets = runs.wallets_of(&run).expect("wallets");
    wallets.sort();
    let mut expected = vec![bench.wallet(FIRST), bench.wallet(SECOND)];
    expected.sort();
    assert_eq!(wallets, expected);
    let allow = runs.allow_list(&run).expect("allow list");
    assert_eq!(allow.len(), 2);
    for entry in allow {
        assert_eq!(entry.kind, AllowKind::Recipient);
        assert_eq!(entry.chain_key, ARBITRUM);
    }
}

#[test]
fn a_run_past_its_hour_signs_nothing() {
    let bench = Bench::new();
    let run = two_withdrawals(&bench);
    bench.clock.advance_ms(3_600_000);
    let first = spec(&bench, FIRST, "ARBITRUM", "0.25", Some("w1"));
    assert_eq!(
        admit(&bench, &run, "acc-1", &first),
        Err(SignError::RunStopped)
    );
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Limit);
    assert_eq!(record.stop_reason.as_deref(), Some("deadline"));
}

#[test]
fn a_finished_run_signs_nothing_and_says_how_it_ended() {
    let bench = Bench::new();
    let run = two_withdrawals(&bench);
    let first = spec(&bench, FIRST, "ARBITRUM", "0.25", Some("w1"));
    assert_eq!(admit(&bench, &run, "acc-1", &first), Ok(()));
    let line = Line::new(Level::Info, &Word::of("withdraw"), Key::Withdraw)
        .with("asset", Var::asset("ETH"))
        .with("network", Var::network("evm:42161"))
        .with("status", Var::word(&Word::of("requested")));
    bench
        .book
        .withdrawal_result(&bench.database, &run, &line, bench.now());
    let line = line.message();
    bench
        .book
        .finish_withdrawals(&bench.database, &run, WithdrawEnd::Failed, bench.now());
    let second = spec(&bench, SECOND, "ARBITRUM", "0.5", Some("w2"));
    assert_eq!(
        admit(&bench, &run, "acc-1", &second),
        Err(SignError::RunStopped)
    );
    let runs = Runs::new(bench.database.clone());
    assert_eq!(runs.get(&run).expect("reads").status, RunStatus::Failed);
    let events = runs.events(&run).expect("events");
    let lines: Vec<(&str, &str)> = events
        .iter()
        .map(|e| (e.step.as_str(), e.message.as_str()))
        .collect();
    assert_eq!(
        lines,
        vec![
            ("run", "start; limit=0.01; actions=2; hours=1"),
            ("withdraw", "signed; exchange=binance"),
            ("withdraw", line.as_str()),
            ("withdraw", "failed; reason=withdrawals")
        ]
    );
}

#[test]
fn every_withdrawal_requested_ends_the_run_done() {
    let bench = Bench::new();
    let run = two_withdrawals(&bench);
    bench
        .book
        .finish_withdrawals(&bench.database, &run, WithdrawEnd::Done, bench.now());
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Done);
    assert!(!bench.book.is_active(&run));
}

#[test]
fn a_permit_needs_a_withdrawal() {
    let bench = Bench::new();
    let none = bench
        .book
        .approve_withdrawals(&bench.database, Vec::new(), bench.now());
    assert_eq!(none, Err(RunError::NoOrders));
}
