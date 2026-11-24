//! A transfer from the trading account to the funding account (E10, ADR 0068): the policy reads it from the
//! request, `sign_request` never signs it, `sign_in_run` signs it only once the run's gate admits what the core
//! read, exactly as unmodified ccxt signs it. The funding reads are plain reads. All keys are fictional.

use std::sync::Mutex;

use super::tests::{Accounts, NOW, TestVault, case, open_policy, setup, vectors};
use super::*;

/// A gate that admits transfers as it is told to, refuses everything else and remembers what it was asked.
struct Gate {
    answer: Result<(), SignError>,
    transfers: Mutex<Vec<(String, String, ExchangeId, TransferSpec)>>,
}

impl Gate {
    fn answering(answer: Result<(), SignError>) -> Self {
        Self {
            answer,
            transfers: Mutex::new(Vec::new()),
        }
    }
}

impl RunGate for Gate {
    fn admit(
        &self,
        _: &str,
        _: &str,
        _: ExchangeId,
        _: &OrderSpec,
        _: u64,
    ) -> Result<(), SignError> {
        Err(SignError::RunNotAllowed)
    }

    fn admit_withdrawal(
        &self,
        _: &str,
        _: &str,
        _: ExchangeId,
        _: &WithdrawSpec,
        _: u64,
    ) -> Result<(), SignError> {
        Err(SignError::RunNotAllowed)
    }

    fn admit_transfer(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        transfer: &TransferSpec,
        _now_ms: u64,
    ) -> Result<(), SignError> {
        let asked = (
            run.to_owned(),
            account.to_owned(),
            exchange,
            transfer.clone(),
        );
        self.transfers.lock().expect("gate").push(asked);
        self.answer
    }
}

fn exchange_of(name: &str) -> ExchangeId {
    ExchangeId::parse(name.split('-').next().expect("name")).expect("id")
}

fn named(part: &str) -> Vec<String> {
    vectors()
        .cases
        .into_iter()
        .map(|c| c.name)
        .filter(|name| name.contains(part))
        .collect()
}

fn sign_in(name: &str, gate: &Gate) -> Result<SignedRequest, SignError> {
    let (vectors, input) = case(name);
    let (mut vault, accounts): (TestVault, Accounts) = setup(&vectors.credentials);
    let exchange = exchange_of(name);
    let call = RunCall { run: "run-1", gate };
    sign_in_run(
        &accounts,
        &mut vault,
        &open_policy(),
        NOW,
        (exchange.as_str(), exchange),
        input,
        &call,
    )
}

fn sign_outside(name: &str) -> Result<SignedRequest, SignError> {
    let (vectors, input) = case(name);
    let (mut vault, accounts): (TestVault, Accounts) = setup(&vectors.credentials);
    let exchange = exchange_of(name);
    sign_request(
        &accounts,
        &mut vault,
        &open_policy(),
        NOW,
        exchange.as_str(),
        exchange,
        input,
    )
}

fn expected(name: &str) -> (String, Option<String>) {
    let case = vectors()
        .cases
        .into_iter()
        .find(|c| c.name == name)
        .expect("case");
    (case.expected.url, case.expected.body)
}

#[test]
fn the_funding_reads_are_signed_as_ccxt_signs_them() {
    let names = named("-funding");
    assert_eq!(names, ["okx-funding", "kucoin-funding"]);
    for name in names {
        let signed = sign_outside(&name).unwrap_or_else(|e| panic!("{name}: {e}"));
        assert_eq!((signed.url, signed.body), expected(&name), "{name}");
    }
}

#[test]
fn the_policy_reads_a_transfer_from_the_request() {
    let names = named("-transfer-");
    assert_eq!(names.len(), 4);
    for name in names {
        let (_, input) = case(&name);
        let operation = open_policy().check(exchange_of(&name), &input, NOW);
        assert!(
            matches!(operation, Ok(Operation::Transfer(_))),
            "{name}: {operation:?}"
        );
    }
}

#[test]
fn a_transfer_is_never_signed_outside_a_run() {
    for name in named("-transfer-") {
        assert_eq!(
            sign_outside(&name).map(|_| ()),
            Err(SignError::OperationNotAllowed),
            "{name}"
        );
    }
}

#[test]
fn an_admitted_transfer_is_signed_as_ccxt_signs_it() {
    for name in named("-transfer-") {
        let gate = Gate::answering(Ok(()));
        let signed = sign_in(&name, &gate).unwrap_or_else(|e| panic!("{name}: {e}"));
        assert_eq!((signed.url, signed.body), expected(&name), "{name}");
        let asked = gate.transfers.lock().expect("gate");
        assert_eq!(asked.len(), 1, "{name}");
        let (run, account, exchange, transfer) = &asked[0];
        assert_eq!(
            (run.as_str(), account.as_str()),
            ("run-1", exchange.as_str())
        );
        let (coin, amount, id) = if name.ends_with("-eth") {
            ("ETH", "0.2502", "t0000000000000001")
        } else {
            ("USDC", "151.5", "t0000000000000002")
        };
        assert_eq!(transfer.coin, coin, "{name}");
        assert_eq!(
            transfer.amount,
            Decimal::parse(amount).expect("dec"),
            "{name}"
        );
        assert_eq!(transfer.client_id, id, "{name}");
    }
}

#[test]
fn the_gate_refusal_is_the_answer_and_nothing_is_signed() {
    for refusal in [
        SignError::TransferMismatch,
        SignError::RunStopped,
        SignError::RunNotAllowed,
    ] {
        let gate = Gate::answering(Err(refusal));
        assert_eq!(sign_in("okx-transfer-eth", &gate).map(|_| ()), Err(refusal));
    }
}

#[test]
fn a_transfer_on_an_exchange_without_a_funding_account_is_not_an_operation() {
    let (_, mut input) = case("okx-transfer-eth");
    input.url = input
        .url
        .replace("/api/v5/asset/transfer", "/sapi/v1/asset/transfer");
    assert_eq!(
        open_policy().check(ExchangeId::Binance, &input, NOW),
        Err(SignError::OperationNotAllowed)
    );
}
