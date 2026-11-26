//! A withdrawal to a wallet (EX-09, E06): a run of exactly this withdrawal, to the wallet's own address, which
//! the core signs once; a key without the right, an exchange without withdrawals and a wallet of another network
//! are refused before the exchange is asked (criterion 1).

use super::testing::{ADDRESSES, ARBITRUM, Bench, T0};
use super::*;
use crate::db::{ActivityLog, RunStatus, Runs};

const NOW: &dyn Fn() -> u64 = &|| T0;

fn request(
    bench: &Bench,
    wallet: &str,
    asset: &str,
    network: &str,
    amount: &str,
) -> WithdrawRequest {
    WithdrawRequest {
        account_id: bench.main.clone(),
        wallet_id: wallet.to_owned(),
        asset: asset.to_owned(),
        network: network.to_owned(),
        amount: amount.to_owned(),
    }
}

fn last_audit(bench: &Bench) -> (String, String) {
    let line = ActivityLog::new(bench.database.clone())
        .recent(1)
        .expect("reads")
        .remove(0);
    (line.action, line.details)
}

/// The run of a withdrawal that went through: one action, done, its recipient the wallet, and a log
/// without amounts or addresses.
fn run_is_done(bench: &Bench, run: &str) {
    let runs = Runs::new(bench.database.clone());
    let record = runs.get(run).expect("the run");
    assert_eq!(
        (record.status, record.max_actions, record.actions_done),
        (RunStatus::Done, 1, 1)
    );
    assert_eq!(
        runs.wallets_of(run).expect("wallets"),
        vec![bench.wallets[0].clone()]
    );
    let events: Vec<String> = runs
        .events(run)
        .expect("events")
        .into_iter()
        .map(|e| e.message)
        .collect();
    assert_eq!(
        events,
        vec![
            "start; limit=0.01; actions=1; hours=1".to_owned(),
            "signed; exchange=binance".to_owned(),
            "withdraw; asset=USDC; network=evm:42161; status=requested".to_owned(),
            "done".to_owned()
        ]
    );
}

#[test]
fn a_withdrawal_goes_to_the_wallet_of_the_request_in_a_run_of_one_action() {
    let bench = Bench::new();
    let node = bench.node();
    let request = request(&bench, &bench.wallets[0], "USDC", ARBITRUM, "150.50");
    let done = withdraw_with(&bench.fixture, &bench.book, &node, &request, NOW)
        .0
        .expect("requested");
    assert_eq!(done.id, "7213fea8");
    let asked = node.asked.lock().expect("asked");
    assert_eq!(asked.len(), 1);
    let call = &asked[0];
    assert_eq!(
        (
            call.coin.as_str(),
            call.network,
            call.address.as_str(),
            call.amount.as_str()
        ),
        ("USDC", "ARBONE", ADDRESSES[0], "150.5")
    );
    assert_eq!(call.account, bench.main);
    let id = call.client_id.as_str();
    assert!((8..=24).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric()));
    run_is_done(&bench, &call.run);
    assert_eq!(bench.book.active_count(), 0);
    assert_eq!(
        last_audit(&bench),
        (
            "withdraw".to_owned(),
            "exchange=binance; asset=USDC; network=evm:42161; status=requested".to_owned()
        )
    );
}

#[test]
fn a_sidecar_that_writes_another_address_is_refused_by_the_core() {
    let bench = Bench::new();
    let mut node = bench.node();
    // Even another wallet of the database is not the wallet of this withdrawal.
    node.pays_to = Some(ADDRESSES[1]);
    let request = request(&bench, &bench.wallets[0], "USDC", ARBITRUM, "150");
    let result = withdraw_with(&bench.fixture, &bench.book, &node, &request, NOW).0;
    assert_eq!(result, Err(ExchangeTransferError::Refused));
    let run = node.asked.lock().expect("asked")[0].run.clone();
    let record = Runs::new(bench.database.clone())
        .get(&run)
        .expect("the run");
    assert_eq!((record.status, record.actions_done), (RunStatus::Failed, 0));
    assert_eq!(last_audit(&bench).0, "withdraw_failed");
}

fn refused_unasked(bench: &Bench, request: &WithdrawRequest) -> ExchangeTransferError {
    let node = bench.node();
    let result = withdraw_with(&bench.fixture, &bench.book, &node, request, NOW).0;
    assert!(
        node.asked.lock().expect("asked").is_empty(),
        "the exchange is not asked"
    );
    result.expect_err("refused")
}

#[test]
fn a_key_without_the_withdrawal_right_is_refused_before_anything_is_sent() {
    let bench = Bench::new();
    let mut request = request(&bench, &bench.wallets[0], "USDC", ARBITRUM, "10");
    request.account_id = bench.sub.clone();
    assert_eq!(
        refused_unasked(&bench, &request),
        ExchangeTransferError::NoWithdrawRight
    );
    assert_eq!(bench.book.active_count(), 0, "no run was permitted");
}

#[test]
fn the_exchange_saying_the_key_may_not_withdraw_reads_the_same() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.answer = Err(ExchangeTransferError::NoWithdrawRight);
    let request = request(&bench, &bench.wallets[0], "USDC", ARBITRUM, "10");
    let result = withdraw_with(&bench.fixture, &bench.book, &node, &request, NOW).0;
    assert_eq!(result, Err(ExchangeTransferError::NoWithdrawRight));
    assert_eq!(
        last_audit(&bench),
        (
            "withdraw_failed".to_owned(),
            "exchange=binance; asset=USDC; network=evm:42161; status=failed; reason=no_permission"
                .to_owned()
        )
    );
}

#[test]
fn what_cannot_be_a_withdrawal_is_refused_before_the_exchange_is_asked() {
    let bench = Bench::new();
    let first = bench.wallets[0].as_str();
    let cases = [
        // The Solana wallet cannot take a coin on Arbitrum, nor an EVM wallet one on Solana.
        (
            request(&bench, &bench.sol, "USDC", ARBITRUM, "10"),
            ExchangeTransferError::Unsupported,
        ),
        (
            request(&bench, first, "USDC", "solana", "10"),
            ExchangeTransferError::Unsupported,
        ),
        (
            request(&bench, first, "USDC", "evm:137", "10"),
            ExchangeTransferError::Unsupported,
        ),
        (
            request(&bench, first, "DOGE", ARBITRUM, "1"),
            ExchangeTransferError::UnknownToken,
        ),
        (
            request(&bench, "no-such-wallet", "USDC", ARBITRUM, "10"),
            ExchangeTransferError::UnknownWallet,
        ),
        (
            request(&bench, first, "USDC", ARBITRUM, "1e3"),
            ExchangeTransferError::BadAmount,
        ),
        (
            request(&bench, first, "USDC", ARBITRUM, "0"),
            ExchangeTransferError::BadAmount,
        ),
        (
            request(&bench, first, "USDC", ARBITRUM, "705.61"),
            ExchangeTransferError::NotEnough,
        ),
    ];
    for (request, expected) in cases {
        assert_eq!(refused_unasked(&bench, &request), expected, "{request:?}");
    }
    let mut unknown = request(&bench, first, "USDC", ARBITRUM, "10");
    unknown.account_id = "no-such-account".to_owned();
    assert_eq!(
        refused_unasked(&bench, &unknown),
        ExchangeTransferError::UnknownAccount
    );
}

#[test]
fn htx_has_no_withdrawals() {
    let bench = Bench::new();
    let htx = crate::db::Exchanges::new(bench.database.clone())
        .add_account(crate::db::NewExchangeAccount {
            exchange: "htx".to_owned(),
            kind: crate::db::ExchangeKind::Main,
            parent_id: None,
            label: "Main account".to_owned(),
            external_id: None,
            secret_id: Some(crate::db::test_support::add_secret(&bench.database)),
            permissions: "read,spot?,withdraw?".to_owned(),
        })
        .expect("adds");
    bench.account_holds(&htx, &[("USDC", "100")]);
    let mut request = request(&bench, &bench.wallets[0], "USDC", ARBITRUM, "10");
    request.account_id = htx;
    assert_eq!(
        refused_unasked(&bench, &request),
        ExchangeTransferError::Unsupported
    );
}

#[test]
fn a_locked_vault_withdraws_nothing() {
    let bench = Bench::new();
    bench
        .fixture
        .call(|v| {
            v.lock();
            Ok(())
        })
        .0
        .expect("locks");
    let request = request(&bench, &bench.wallets[0], "USDC", ARBITRUM, "10");
    assert_eq!(
        refused_unasked(&bench, &request),
        ExchangeTransferError::Locked
    );
}
