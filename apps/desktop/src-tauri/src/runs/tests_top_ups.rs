//! Top-ups of a withdrawal run (E10, ADR 0068): a withdrawal of OKX or KuCoin may carry one transfer of its coin
//! from the trading account to the funding account of the same account, up to the amount and the fee of the
//! withdrawal, with the core's id, before the withdrawal is signed. Nothing else gets through; a top-up is not an
//! action of the run and costs nothing (the coin stays on the account).

use super::testing::Bench;
use super::withdrawals::{Payout, PermittedWithdrawal};
use crate::db::{RunStatus, Runs, Wallets};
use crate::signer::exchange::{Decimal, ExchangeId, SignError, TransferSpec, WithdrawSpec};

const ARBITRUM: &str = "evm:42161";
const FIRST: &str = "native-ethereum";
const SECOND: &str = "native-large-value";

fn decimal(text: &str) -> Decimal {
    Decimal::parse(text).expect("a plain decimal")
}

fn permitted(bench: &Bench, exchange: ExchangeId, name: &str, amount: &str) -> PermittedWithdrawal {
    let wallet = Wallets::new(bench.database.clone())
        .get(&bench.wallet(name))
        .expect("a wallet");
    let payout = Payout {
        account: "acc-1".to_owned(),
        exchange,
        coin: "ETH".to_owned(),
        network: ARBITRUM.to_owned(),
        amount: decimal(amount),
        client_id: Some(format!("w{name}").replace('-', "")),
    };
    PermittedWithdrawal::to_wallet(&wallet, payout).expect("a wallet of the network")
}

/// A run of two OKX withdrawals of 0.25 and 0.5 ETH, each with a top-up up to its amount plus a fee of 0.0002.
fn run_with_top_ups(bench: &Bench) -> String {
    let withdrawals = vec![
        permitted(bench, ExchangeId::Okx, FIRST, "0.25")
            .with_top_up(decimal("0.2502"), "t1".to_owned())
            .expect("OKX tops up"),
        permitted(bench, ExchangeId::Okx, SECOND, "0.5")
            .with_top_up(decimal("0.5002"), "t2".to_owned())
            .expect("OKX tops up"),
    ];
    bench
        .book
        .approve_withdrawals(&bench.database, withdrawals, bench.now())
        .expect("approves")
}

fn transfer(coin: &str, amount: &str, id: &str) -> TransferSpec {
    TransferSpec {
        coin: coin.to_owned(),
        amount: decimal(amount),
        client_id: id.to_owned(),
    }
}

fn admit(bench: &Bench, run: &str, account: &str, spec: &TransferSpec) -> Result<(), SignError> {
    bench.book.admit_transfer(
        &bench.database,
        run,
        account,
        ExchangeId::Okx,
        spec,
        bench.now(),
    )
}

#[test]
fn a_top_up_within_its_cap_is_admitted_once_and_is_not_an_action() {
    let bench = Bench::new();
    let run = run_with_top_ups(&bench);
    assert_eq!(
        admit(&bench, &run, "acc-1", &transfer("ETH", "0.2502", "t1")),
        Ok(())
    );
    assert_eq!(
        admit(&bench, &run, "acc-1", &transfer("ETH", "0.1", "t1")),
        Err(SignError::TransferMismatch),
        "signed once"
    );
    assert_eq!(
        admit(&bench, &run, "acc-1", &transfer("ETH", "0.0001", "t2")),
        Ok(())
    );
    assert_eq!(bench.book.tally(&run).expect("goes on").actions(), 0);
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!((record.actions_done, record.max_actions), (0, 2));
}

#[test]
fn anything_but_a_permitted_top_up_is_refused() {
    let bench = Bench::new();
    let run = run_with_top_ups(&bench);
    for changed in [
        transfer("ETH", "0.2503", "t1"),
        transfer("ETH", "0.5003", "t2"),
        transfer("USDC", "0.1", "t1"),
        transfer("ETH", "0.1", "t3"),
        transfer("ETH", "0.1", "w1"),
    ] {
        assert_eq!(
            admit(&bench, &run, "acc-1", &changed),
            Err(SignError::TransferMismatch),
            "{changed:?}"
        );
    }
    let kucoin = bench.book.admit_transfer(
        &bench.database,
        &run,
        "acc-1",
        ExchangeId::Kucoin,
        &transfer("ETH", "0.1", "t1"),
        bench.now(),
    );
    assert_eq!(kucoin, Err(SignError::TransferMismatch));
    assert_eq!(
        admit(&bench, &run, "acc-2", &transfer("ETH", "0.1", "t1")),
        Err(SignError::RunNotAllowed)
    );
    let events = Runs::new(bench.database.clone())
        .events(&run)
        .expect("events");
    assert!(
        events
            .iter()
            .any(|e| e.message == "refused; reason=transfer")
    );
}

#[test]
fn a_top_up_comes_before_its_withdrawal_only() {
    let bench = Bench::new();
    let run = run_with_top_ups(&bench);
    let wallet = Wallets::new(bench.database.clone())
        .get(&bench.wallet(FIRST))
        .expect("a wallet");
    let withdrawal = WithdrawSpec {
        coin: "ETH".to_owned(),
        chain: "ETH-Arbitrum One".to_owned(),
        address: wallet.address,
        amount: decimal("0.25"),
        client_id: Some(format!("w{FIRST}").replace('-', "")),
    };
    let signed = bench.book.admit_withdrawal(
        &bench.database,
        &run,
        "acc-1",
        ExchangeId::Okx,
        &withdrawal,
        bench.now(),
    );
    assert_eq!(signed, Ok(()));
    assert_eq!(
        admit(&bench, &run, "acc-1", &transfer("ETH", "0.1", "t1")),
        Err(SignError::TransferMismatch)
    );
}

#[test]
fn only_okx_and_kucoin_withdrawals_carry_a_top_up_up_from_their_amount() {
    let bench = Bench::new();
    let binance = permitted(&bench, ExchangeId::Binance, FIRST, "0.25");
    assert!(
        binance
            .with_top_up(decimal("0.2502"), "t1".to_owned())
            .is_none()
    );
    let kucoin = permitted(&bench, ExchangeId::Kucoin, FIRST, "0.25");
    assert!(
        kucoin
            .clone()
            .with_top_up(decimal("0.2502"), "t1".to_owned())
            .is_some()
    );
    assert!(
        kucoin
            .clone()
            .with_top_up(decimal("0.24"), "t1".to_owned())
            .is_none()
    );
    assert!(
        kucoin
            .with_top_up(decimal("0.2502"), "t-1".to_owned())
            .is_none()
    );
}

#[test]
fn a_withdrawal_without_a_top_up_permits_no_transfer() {
    let bench = Bench::new();
    let withdrawals = vec![permitted(&bench, ExchangeId::Okx, FIRST, "0.25")];
    let run = bench
        .book
        .approve_withdrawals(&bench.database, withdrawals, bench.now())
        .expect("approves");
    assert_eq!(
        admit(&bench, &run, "acc-1", &transfer("ETH", "0.1", "t1")),
        Err(SignError::TransferMismatch)
    );
}

#[test]
fn a_run_past_its_deadline_tops_up_nothing() {
    let bench = Bench::new();
    let run = run_with_top_ups(&bench);
    bench.clock.advance_ms(3_600_000);
    assert_eq!(
        admit(&bench, &run, "acc-1", &transfer("ETH", "0.1", "t1")),
        Err(SignError::RunStopped)
    );
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Limit);
}
