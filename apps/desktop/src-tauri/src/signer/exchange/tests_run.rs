//! Orders inside a run (E07, ADR 0064): the core signs an order only when the run's gate admits the order it read
//! from the request itself; reads stay as they were. All keys are fictional.

use std::sync::Mutex;

use super::tests::{Accounts, NOW, TestVault, case, open_policy, setup, vectors};
use super::*;

/// A gate that admits what it is told to and remembers what it was asked.
struct Gate {
    answer: Result<(), SignError>,
    asked: Mutex<Vec<(String, String, ExchangeId, OrderSpec)>>,
    withdrawals: Mutex<Vec<(String, String, ExchangeId, WithdrawSpec)>>,
}

impl Gate {
    fn answering(answer: Result<(), SignError>) -> Self {
        Self {
            answer,
            asked: Mutex::new(Vec::new()),
            withdrawals: Mutex::new(Vec::new()),
        }
    }
}

impl RunGate for Gate {
    fn admit_transfer(
        &self,
        _: &str,
        _: &str,
        _: ExchangeId,
        _: &TransferSpec,
        _: u64,
    ) -> Result<(), SignError> {
        Err(SignError::RunNotAllowed)
    }

    fn admit_withdrawal(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        withdrawal: &WithdrawSpec,
        _now_ms: u64,
    ) -> Result<(), SignError> {
        let asked = (
            run.to_owned(),
            account.to_owned(),
            exchange,
            withdrawal.clone(),
        );
        self.withdrawals.lock().expect("gate").push(asked);
        self.answer
    }

    fn admit(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        order: &OrderSpec,
        _now_ms: u64,
    ) -> Result<(), SignError> {
        let asked = (run.to_owned(), account.to_owned(), exchange, order.clone());
        self.asked.lock().expect("gate").push(asked);
        self.answer
    }
}

fn exchange_of(name: &str) -> ExchangeId {
    ExchangeId::parse(name.split('-').next().expect("name")).expect("id")
}

fn sign_in(name: &str, gate: &Gate) -> Result<SignedRequest, SignError> {
    let (vectors, input) = case(name);
    let (mut vault, accounts): (TestVault, Accounts) = setup(&vectors.credentials);
    let exchange = exchange_of(name);
    let account = exchange.as_str();
    let call = RunCall { run: "run-1", gate };
    sign_in_run(
        &accounts,
        &mut vault,
        &open_policy(),
        NOW,
        (account, exchange),
        input,
        &call,
    )
}

fn order_vectors() -> Vec<String> {
    vectors()
        .cases
        .into_iter()
        .map(|c| c.name)
        .filter(|name| name.ends_with("-post") && !name.starts_with("htx"))
        .collect()
}

#[test]
fn an_admitted_order_is_signed_as_the_exchange_signs_it() {
    let names = order_vectors();
    assert_eq!(names.len(), 7);
    for name in names {
        let gate = Gate::answering(Ok(()));
        let signed = sign_in(&name, &gate).unwrap_or_else(|e| panic!("{name}: {e}"));
        let expected = vectors()
            .cases
            .into_iter()
            .find(|c| c.name == name)
            .expect("case")
            .expected;
        assert_eq!(signed.url, expected.url, "{name}");
        assert_eq!(signed.body, expected.body, "{name}");
        let asked = gate.asked.lock().expect("gate");
        assert_eq!(asked.len(), 1, "{name}");
        let (run, account, exchange, order) = &asked[0];
        assert_eq!(
            (run.as_str(), account.as_str()),
            ("run-1", exchange.as_str())
        );
        assert_eq!(order.side, Side::Buy, "{name}");
        assert_eq!(order.kind, OrderKind::Limit, "{name}");
        assert_eq!(
            order.amount,
            OrderAmount::Base(Decimal::parse("0.001").expect("dec"))
        );
        assert_eq!(order.price, Decimal::parse("10000"));
    }
}

#[test]
fn the_gate_refusal_is_the_answer_and_nothing_is_signed() {
    for refusal in [
        SignError::OrderMismatch,
        SignError::RunStopped,
        SignError::RunNotAllowed,
    ] {
        let gate = Gate::answering(Err(refusal));
        assert_eq!(sign_in("binance-post", &gate).map(|_| ()), Err(refusal));
    }
}

#[test]
fn htx_orders_are_refused_even_in_a_run() {
    let gate = Gate::answering(Ok(()));
    assert_eq!(
        sign_in("htx-post", &gate).map(|_| ()),
        Err(SignError::OperationNotAllowed)
    );
    assert!(gate.asked.lock().expect("gate").is_empty());
}

#[test]
fn reads_in_a_run_are_signed_without_asking_the_gate() {
    let gate = Gate::answering(Err(SignError::RunStopped));
    assert!(sign_in("bybit-get", &gate).is_ok());
    assert!(gate.asked.lock().expect("gate").is_empty());
}

#[test]
fn a_stale_order_is_refused_before_the_gate_counts_it() {
    let (vectors, input) = case("okx-post");
    let (mut vault, accounts): (TestVault, Accounts) = setup(&vectors.credentials);
    let gate = Gate::answering(Ok(()));
    let call = RunCall {
        run: "run-1",
        gate: &gate,
    };
    let late = NOW + 60_000;
    let result = sign_in_run(
        &accounts,
        &mut vault,
        &open_policy(),
        late,
        ("okx", ExchangeId::Okx),
        input,
        &call,
    );
    assert_eq!(result.map(|_| ()), Err(SignError::StaleTimestamp));
    assert!(gate.asked.lock().expect("gate").is_empty());
}

#[test]
fn every_order_the_sidecar_writes_is_read_and_signed_as_ccxt_signs_it() {
    let names: Vec<String> = vectors()
        .cases
        .into_iter()
        .map(|c| c.name)
        .filter(|name| name.contains("-order-"))
        .collect();
    assert_eq!(names.len(), 21);
    for name in names {
        let gate = Gate::answering(Ok(()));
        let signed = sign_in(&name, &gate).unwrap_or_else(|e| panic!("{name}: {e}"));
        let expected = vectors()
            .cases
            .into_iter()
            .find(|c| c.name == name)
            .expect("case")
            .expected;
        assert_eq!(
            (signed.url, signed.body),
            (expected.url, expected.body),
            "{name}"
        );
        let asked = gate.asked.lock().expect("gate");
        let order = &asked[0].3;
        let (side, kind, amount, price) = match name.rsplit_once("-order-").expect("kind").1 {
            "market-sell" => (Side::Sell, OrderKind::Market, "1000", None),
            "market-buy" => (Side::Buy, OrderKind::Market, "12.5", None),
            _ => (Side::Sell, OrderKind::Limit, "1000", Some("0.83")),
        };
        let amount = Decimal::parse(amount).expect("amount");
        let amount = if name.starts_with("gate") && side == Side::Buy {
            OrderAmount::Quote(amount)
        } else {
            OrderAmount::Base(amount)
        };
        assert_eq!(
            (order.side, order.kind, &order.amount, &order.price),
            (side, kind, &amount, &price.and_then(Decimal::parse)),
            "{name}"
        );
        assert!(order.symbol.starts_with("ARB"), "{name}");
    }
}

fn withdraw_vectors() -> Vec<String> {
    vectors()
        .cases
        .into_iter()
        .map(|c| c.name)
        .filter(|name| name.contains("-withdraw-"))
        .collect()
}

/// The coin, the amount, the address, the id of the request and the network of the withdrawal the vector
/// `name` asks for.
fn withdrawal_of(name: &str) -> [&'static str; 5] {
    match name.rsplit_once("-withdraw-").expect("kind").1 {
        "eth" => [
            "ETH",
            "0.25",
            "0x00000000000000000000000000000000000E0601",
            "w0000000000000001",
            "evm:42161",
        ],
        "usdc" => [
            "USDC",
            "150",
            "0x00000000000000000000000000000000000E0602",
            "w0000000000000002",
            "evm:1",
        ],
        _ => [
            "SOL",
            "1.5",
            "E0603FictionaLSoLanaAddressXXXXXXXXXXXXXXXXX",
            "w0000000000000003",
            "solana",
        ],
    }
}

#[test]
fn every_withdrawal_the_sidecar_writes_is_read_and_signed_as_ccxt_signs_it() {
    let names = withdraw_vectors();
    assert_eq!(names.len(), 21);
    for name in names {
        let gate = Gate::answering(Ok(()));
        let signed = sign_in(&name, &gate).unwrap_or_else(|e| panic!("{name}: {e}"));
        let expected = vectors()
            .cases
            .into_iter()
            .find(|c| c.name == name)
            .expect("case")
            .expected;
        assert_eq!(
            (signed.url, signed.body),
            (expected.url, expected.body),
            "{name}"
        );
        assert!(gate.asked.lock().expect("gate").is_empty(), "{name}");
        let asked = gate.withdrawals.lock().expect("gate");
        assert_eq!(asked.len(), 1, "{name}");
        let (run, account, exchange, withdrawal) = &asked[0];
        assert_eq!(
            (run.as_str(), account.as_str()),
            ("run-1", exchange.as_str())
        );
        let [coin, amount, address, id, network] = withdrawal_of(&name);
        let id = (!name.starts_with("kucoin")).then(|| id.to_owned());
        assert_eq!(
            (
                withdrawal.coin.as_str(),
                &withdrawal.amount,
                withdrawal.address.as_str()
            ),
            (coin, &Decimal::parse(amount).expect("amount"), address),
            "{name}"
        );
        assert_eq!(withdrawal.client_id, id, "{name}");
        assert!(
            names_network(network, coin, &withdrawal.chain),
            "{name}: {}",
            withdrawal.chain
        );
    }
}

#[test]
fn the_gate_refusal_of_a_withdrawal_is_the_answer_and_nothing_is_signed() {
    for refusal in [
        SignError::WithdrawalMismatch,
        SignError::RunStopped,
        SignError::RunNotAllowed,
    ] {
        let gate = Gate::answering(Err(refusal));
        let result = sign_in("okx-withdraw-eth", &gate);
        assert_eq!(result.map(|_| ()), Err(refusal));
    }
}

#[test]
fn a_stale_withdrawal_is_refused_before_the_gate_counts_it() {
    let (vectors, input) = case("gate-withdraw-usdc");
    let (mut vault, accounts): (TestVault, Accounts) = setup(&vectors.credentials);
    let gate = Gate::answering(Ok(()));
    let call = RunCall {
        run: "run-1",
        gate: &gate,
    };
    let result = sign_in_run(
        &accounts,
        &mut vault,
        &open_policy(),
        NOW + 60_000,
        ("gate", ExchangeId::Gate),
        input,
        &call,
    );
    assert_eq!(result.map(|_| ()), Err(SignError::StaleTimestamp));
    assert!(gate.withdrawals.lock().expect("gate").is_empty());
}
