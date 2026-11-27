//! A batch of withdrawals from OKX or KuCoin (E10, ADR 0068): they pay only from the funding account, so before each
//! withdrawal the queue reads it and moves what it lacks (the amount and the fee) from the trading account, inside
//! the run; a transfer that went through without an answer is found by the next read, not sent twice.

use std::sync::Mutex;

use super::super::ExchangeTransferError as Error;
use super::super::TransferDirection::Withdraw;
use super::super::node::WithdrawCall;
use super::node::{BatchNode, Checked, Lookup, Outcome, Terms, TopUpCall};
use super::testing::{Bench, Node};
use super::{BatchOpStatus, BatchState, resume_with, start_with};
use crate::commands::spot::math::{Amount, cmp, minus, parse, plus, text};
use crate::commands::transfer::{RunRef, SendError, TransferCall};
use crate::signer::exchange::{Decimal, ExchangeId, TransferSpec};

const NONE: &dyn Fn(&BatchState) = &|_| {};
const FEE: &str = "0.0001";

/// The stand-in exchange with a funding account: a withdrawal over what funding holds is refused as the exchange
/// refuses it («insufficient balance»); a transfer is taken only when the run's gate admits it.
struct Funding<'a> {
    inner: Node<'a>,
    bench: &'a Bench,
    funding: Mutex<Amount>,
    read: Mutex<u32>,
    /// Every transfer asked, taken or not.
    asked: Mutex<u32>,
    top_ups: Mutex<Vec<TopUpCall>>,
    /// The next transfer is taken by the exchange but gets no answer.
    silent_top_up: Mutex<bool>,
    refuse_top_ups: bool,
}

impl<'a> Funding<'a> {
    fn new(bench: &'a Bench, funding: &str) -> Self {
        Self {
            inner: bench.node(),
            bench,
            funding: Mutex::new(parse(funding).expect("an amount")),
            read: Mutex::new(0),
            asked: Mutex::new(0),
            top_ups: Mutex::new(Vec::new()),
            silent_top_up: Mutex::new(false),
            refuse_top_ups: false,
        }
    }

    fn top_ups(&self) -> Vec<String> {
        let top_ups = self.top_ups.lock().expect("t");
        top_ups.iter().map(|call| call.amount.clone()).collect()
    }
}

impl BatchNode for Funding<'_> {
    fn check(&self, call: &TransferCall, chain_id: u64) -> Result<Checked, Error> {
        self.inner.check(call, chain_id)
    }

    fn send(&self, call: &TransferCall, run: &RunRef) -> Result<String, SendError> {
        self.inner.send(call, run)
    }

    fn receipt(
        &self,
        rpc_url: &str,
        hash: &str,
    ) -> Result<(Outcome, Option<crate::runs::GasPaid>), Error> {
        self.inner.receipt(rpc_url, hash)
    }

    fn terms(&self, e: ExchangeId, a: &str, c: &str, n: &str) -> Result<Option<Terms>, Error> {
        self.inner.terms(e, a, c, n)
    }

    fn withdraw(&self, call: &WithdrawCall) -> Result<String, Error> {
        let need = plus(
            &parse(&call.amount).expect("an amount"),
            &parse(FEE).expect("fee"),
        );
        let mut funding = self.funding.lock().expect("f");
        if cmp(&need, &funding).is_gt() {
            return Err(Error::Rejected);
        }
        let id = self.inner.withdraw(call)?;
        *funding = minus(&funding, &need);
        Ok(id)
    }

    fn lookup(&self, lookup: &Lookup) -> Result<Option<(String, Outcome)>, Error> {
        self.inner.lookup(lookup)
    }

    fn funding_free(&self, _: ExchangeId, _: &str, coin: &str) -> Result<Amount, Error> {
        assert_eq!(coin, "ETH");
        *self.read.lock().expect("r") += 1;
        Ok(self.funding.lock().expect("f").clone())
    }

    fn top_up(&self, call: &TopUpCall) -> Result<String, Error> {
        *self.asked.lock().expect("a") += 1;
        if self.refuse_top_ups {
            return Err(Error::Rejected);
        }
        let spec = TransferSpec {
            coin: call.coin.clone(),
            amount: Decimal::parse(&call.amount).expect("an amount"),
            client_id: call.client_id.clone(),
        };
        self.bench
            .runs
            .admit_transfer(
                &self.bench.database,
                &call.run,
                &call.account,
                call.exchange,
                &spec,
                super::testing::now(),
            )
            .map_err(|_| Error::Refused)?;
        self.top_ups.lock().expect("t").push(call.clone());
        let mut funding = self.funding.lock().expect("f");
        *funding = plus(&funding, &parse(&call.amount).expect("an amount"));
        if std::mem::take(&mut *self.silent_top_up.lock().expect("s")) {
            return Err(Error::Unreachable);
        }
        Ok(format!("t{}", call.client_id))
    }
}

fn statuses(state: &BatchState) -> Vec<BatchOpStatus> {
    state.ops.iter().map(|op| op.status).collect()
}

#[test]
fn okx_withdrawals_top_up_what_funding_lacks_and_go_through() {
    let bench = Bench::on(ExchangeId::Okx);
    let node = Funding::new(&bench, "0.2");
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 3, "0.5"), 3)
        .0
        .expect("runs");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Confirmed; 3]);
    assert_eq!(node.top_ups(), ["0.3001", "0.5001", "0.5001"]);
    assert_eq!(node.inner.withdrawals.lock().expect("w").len(), 3);
    assert_eq!(text(&node.funding.lock().expect("f")), "0");
}

#[test]
fn kucoin_funding_that_covers_the_withdrawal_needs_no_transfer() {
    let bench = Bench::on(ExchangeId::Kucoin);
    let node = Funding::new(&bench, "2");
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 2, "0.5"), 2)
        .0
        .expect("runs");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Confirmed; 2]);
    assert!(node.top_ups().is_empty());
    assert_eq!(*node.read.lock().expect("r"), 2);
}

#[test]
fn binance_pays_from_its_trading_account_and_reads_no_funding() {
    let bench = Bench::new();
    let node = Funding::new(&bench, "5");
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 2, "0.5"), 2)
        .0
        .expect("runs");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Confirmed; 2]);
    assert_eq!(*node.read.lock().expect("r"), 0);
}

#[test]
fn a_refused_transfer_fails_its_operation_and_asks_no_withdrawal() {
    let bench = Bench::on(ExchangeId::Okx);
    let mut node = Funding::new(&bench, "0");
    node.refuse_top_ups = true;
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 2, "0.5"), 2)
        .0
        .expect("runs");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Failed; 2]);
    assert_eq!(
        *node.asked.lock().expect("a"),
        2,
        "each operation asked for its transfer"
    );
    assert!(node.inner.withdrawals.lock().expect("w").is_empty());
}

#[test]
fn a_transfer_that_went_through_unanswered_is_not_sent_again_on_resume() {
    let bench = Bench::on(ExchangeId::Okx);
    let node = Funding::new(&bench, "0");
    *node.silent_top_up.lock().expect("s") = true;
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 1, "0.5"), 1)
        .0
        .expect("runs");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Failed]);
    let state = resume_with(&runner, 1).0.expect("resumes");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Confirmed]);
    assert_eq!(
        node.top_ups(),
        ["0.5001"],
        "one transfer, read back on resume"
    );
    assert_eq!(node.inner.withdrawals.lock().expect("w").len(), 1);
}
