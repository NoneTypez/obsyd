//! A batch of withdrawals (B01, ADR 0067): every permitted withdrawal carries its cost — the amount paid out and the
//! exchange's fee in USD — and the run's limits are the batch's own; a withdrawal past the spend limit stops the
//! run, and a cancel ends it.

use super::testing::Bench;
use super::withdrawals::{Payout, PermittedWithdrawal};
use crate::db::{RunStatus, Runs, Wallets};
use crate::limits::{LimitInput, Usd};
use crate::signer::exchange::{Decimal, ExchangeId, SignError, WithdrawSpec};

const ARBITRUM: &str = "evm:42161";

fn permitted(bench: &Bench, name: &str, amount: &str, id: &str, cost: &str) -> PermittedWithdrawal {
    let wallet = Wallets::new(bench.database.clone())
        .get(&bench.wallet(name))
        .expect("a wallet");
    let payout = Payout {
        account: "acc-1".to_owned(),
        exchange: ExchangeId::Binance,
        coin: "ETH".to_owned(),
        network: ARBITRUM.to_owned(),
        amount: Decimal::parse(amount).expect("amount"),
        client_id: Some(id.to_owned()),
    };
    PermittedWithdrawal::to_wallet(&wallet, payout)
        .expect("a wallet of the network")
        .with_cost(Usd::parse(cost).expect("a cost"))
}

fn spec(bench: &Bench, name: &str, amount: &str, id: &str) -> WithdrawSpec {
    let wallet = Wallets::new(bench.database.clone())
        .get(&bench.wallet(name))
        .expect("a wallet");
    WithdrawSpec {
        coin: "ETH".to_owned(),
        chain: "ARBITRUM".to_owned(),
        address: wallet.address,
        amount: Decimal::parse(amount).expect("amount"),
        client_id: Some(id.to_owned()),
    }
}

fn batch(bench: &Bench, max_usd: &str) -> String {
    let withdrawals = vec![
        permitted(bench, "native-ethereum", "0.1", "w1", "250"),
        permitted(bench, "native-large-value", "0.2", "w2", "500"),
    ];
    let limits = LimitInput {
        max_usd: Some(max_usd.to_owned()),
        max_actions: Some(2),
        hours: Some(6),
    };
    bench
        .book
        .approve_withdrawals_limited(&bench.database, withdrawals, &limits, bench.now())
        .expect("approves")
}

fn admit(bench: &Bench, run: &str, spec: &WithdrawSpec) -> Result<(), SignError> {
    let now = bench.now();
    let database = &bench.database;
    let exchange = ExchangeId::Binance;
    bench
        .book
        .admit_withdrawal(database, run, "acc-1", exchange, spec, now)
}

#[test]
fn each_withdrawal_counts_its_cost_and_the_spend_limit_stops_the_run() {
    let bench = Bench::new();
    let run = batch(&bench, "600");
    let first = spec(&bench, "native-ethereum", "0.1", "w1");
    assert_eq!(admit(&bench, &run, &first), Ok(()));
    let tally = bench.book.tally(&run).expect("goes on");
    assert_eq!(tally.spent().to_text(), "250");
    let second = spec(&bench, "native-large-value", "0.2", "w2");
    assert_eq!(admit(&bench, &run, &second), Err(SignError::RunStopped));
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Limit);
    assert_eq!(record.stop_reason.as_deref(), Some("spend"));
}

#[test]
fn a_cancelled_batch_of_withdrawals_signs_nothing_more() {
    let bench = Bench::new();
    let run = batch(&bench, "5000");
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));
    let first = spec(&bench, "native-ethereum", "0.1", "w1");
    assert_eq!(admit(&bench, &run, &first), Err(SignError::RunStopped));
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Stopped);
}

#[test]
fn a_batch_is_refused_limits_above_the_ceiling() {
    let bench = Bench::new();
    let withdrawals = vec![permitted(&bench, "native-ethereum", "0.1", "w1", "1")];
    let limits = LimitInput {
        max_usd: Some("5000.01".to_owned()),
        max_actions: Some(1),
        hours: Some(6),
    };
    let refused =
        bench
            .book
            .approve_withdrawals_limited(&bench.database, withdrawals, &limits, bench.now());
    assert!(refused.is_err());
}
