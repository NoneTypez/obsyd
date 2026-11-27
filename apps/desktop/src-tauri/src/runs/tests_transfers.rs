//! Runs of exact transfers (B01, ADR 0067): a batch permits a list of transfers, each from one wallet to that
//! wallet's own deposit address. The core signs a transaction only when it is exactly one of them not signed yet,
//! so a wallet never pays the deposit address of another wallet of the same run; the spend limit counts the amount
//! and the worst-case gas in USD; a cancel ends the run.

use super::testing::{Bench, RECIPIENT, TOKEN, claim, request, vector};
use super::*;
use crate::db::{DepositRow, RunStatus, Runs};
use crate::limits::{LimitInput, Usd};

const OTHER: &str = "0x4444444444444444444444444444444444444444";

fn row(wallet: &str, network: &str, address: Option<&str>, memo: Option<&str>) -> DepositRow {
    DepositRow {
        id: format!("row-{wallet}-{network}"),
        wallet_id: wallet.to_owned(),
        wallet_label: String::new(),
        wallet_address: String::new(),
        wallet_chain: "evm".to_owned(),
        account_id: "account".to_owned(),
        account_label: String::new(),
        network: network.to_owned(),
        address: address.map(str::to_owned),
        memo: memo.map(str::to_owned),
        source: None,
    }
}

fn usd(text: &str) -> Usd {
    Usd::parse(text).expect("an amount")
}

/// 0.01 ETH of `wallet` on Ethereum to `to`, worth $30.
pub(super) fn eth(bench: &Bench, wallet: &str, to: &str) -> PermittedTransfer {
    let row = row(&bench.wallet(wallet), "evm:1", Some(to), None);
    let asset = TransferAsset {
        contract: None,
        amount: "10000000000000000".to_owned(),
        value_usd: usd("30"),
    };
    PermittedTransfer::to_deposit(&row, asset).expect("an own address")
}

fn limits(max_usd: &str, actions: u32) -> LimitInput {
    LimitInput {
        max_usd: Some(max_usd.to_owned()),
        max_actions: Some(actions),
        hours: Some(6),
    }
}

pub(super) fn approve(
    bench: &mut Bench,
    transfers: Vec<PermittedTransfer>,
    max_usd: &str,
) -> String {
    let count = u32::try_from(transfers.len()).expect("few");
    let now = bench.now();
    bench
        .book
        .approve_transfers(
            &mut bench.vault,
            &bench.database,
            transfers,
            &limits(max_usd, count),
            now,
        )
        .expect("approves")
}

/// The request of `wallet` that sends what the Ethereum vector sends: 0.01 ETH to RECIPIENT on chain 1.
fn eth_request(bench: &Bench, run: &str, wallet: &str) -> SignRequest {
    SignRequest {
        wallet_id: bench.wallet(wallet),
        ..request(bench, run, "native-ethereum")
    }
}

#[test]
fn every_permitted_transfer_is_signed_once_and_counts_its_amount_and_gas() {
    let mut bench = Bench::new();
    let token_row = row(
        &bench.wallet("token-transfer-arbitrum"),
        "evm:42161",
        Some(RECIPIENT),
        None,
    );
    let token = TransferAsset {
        contract: Some(TOKEN.to_owned()),
        amount: "25000000".to_owned(),
        value_usd: usd("25"),
    };
    let transfers = vec![
        eth(&bench, "native-ethereum", RECIPIENT),
        PermittedTransfer::to_deposit(&token_row, token).expect("an own address"),
    ];
    let run = approve(&mut bench, transfers, "5000");
    let signed = bench
        .sign(&request(&bench, &run, "native-ethereum"))
        .expect("signs");
    assert_eq!(signed.raw, vector("native-ethereum").raw);
    let tally = bench.book.tally(&run).expect("goes on");
    assert_eq!(tally.spent().to_text(), "31.89", "$30 sent + $1.89 of gas");
    let again = bench.sign(&request(&bench, &run, "native-ethereum"));
    assert_eq!(again.expect_err("once"), RunError::ClaimMismatch);
    let token = bench
        .sign(&request(&bench, &run, "token-transfer-arbitrum"))
        .expect("signs the token");
    assert_eq!(token.raw, vector("token-transfer-arbitrum").raw);
    // The run has used its actions and stopped; the batch still knows what each wallet had signed.
    assert!(!bench.book.is_active(&run));
    let wallet = bench.wallet("native-ethereum");
    assert_eq!(bench.book.signed_hash(&run, &wallet), Some(signed.hash));
    assert_eq!(bench.book.signed_hash(&run, "another"), None);
}

#[test]
fn a_wallet_never_pays_the_deposit_address_of_another_wallet_of_the_run() {
    let mut bench = Bench::new();
    let transfers = vec![
        eth(&bench, "native-ethereum", RECIPIENT),
        eth(&bench, "native-large-value", OTHER),
    ];
    let run = approve(&mut bench, transfers, "5000");
    // RECIPIENT is on the run's allow list (the first wallet's address), but not the second wallet's own.
    let crossed = bench.sign(&eth_request(&bench, &run, "native-large-value"));
    assert_eq!(crossed.expect_err("refused"), RunError::ClaimMismatch);
    let tally = bench.book.tally(&run).expect("goes on");
    assert_eq!(tally.actions(), 0);
}

#[test]
fn any_other_amount_or_asset_is_refused() {
    let mut bench = Bench::new();
    let transfers = vec![eth(&bench, "native-ethereum", RECIPIENT)];
    let run = approve(&mut bench, transfers, "5000");
    let mut more = request(&bench, &run, "native-ethereum");
    more.tx.value = "10000000000000001".to_owned();
    more.claim = claim(RECIPIENT, "10000000000000001", None);
    assert_eq!(
        bench.sign(&more).expect_err("refused"),
        RunError::ClaimMismatch
    );
    let mut other_kind = request(&bench, &run, "native-ethereum");
    other_kind.kind = TxKind::Token;
    other_kind.claim = claim(RECIPIENT, "10000000000000000", Some(TOKEN));
    assert!(bench.sign(&other_kind).is_err());
    assert_eq!(bench.book.tally(&run).expect("goes on").actions(), 0);
}

#[test]
fn the_spend_limit_counts_the_amount_sent() {
    let mut bench = Bench::new();
    let transfers = vec![eth(&bench, "native-ethereum", RECIPIENT)];
    let run = approve(&mut bench, transfers, "20");
    let over = bench.sign(&request(&bench, &run, "native-ethereum"));
    assert!(matches!(
        over.expect_err("stopped"),
        RunError::Stopped(crate::limits::LimitHit::Spend)
    ));
}

#[test]
fn a_cancel_ends_the_run_and_it_signs_nothing_more() {
    let mut bench = Bench::new();
    let transfers = vec![
        eth(&bench, "native-ethereum", RECIPIENT),
        eth(&bench, "native-large-value", OTHER),
    ];
    let run = approve(&mut bench, transfers, "5000");
    let now = bench.now();
    assert!(bench.book.cancel(&bench.database, &run, now));
    let after = bench.sign(&request(&bench, &run, "native-ethereum"));
    assert_eq!(after.expect_err("ended"), RunError::Finished);
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Stopped);
    assert!(!bench.book.cancel(&bench.database, "unknown", now));
}

#[test]
fn a_transfer_is_made_only_from_a_wallet_s_own_address_without_a_memo() {
    let asset = || TransferAsset {
        contract: None,
        amount: "1".to_owned(),
        value_usd: usd("1"),
    };
    let none = row("wallet", "evm:1", None, None);
    assert!(PermittedTransfer::to_deposit(&none, asset()).is_none());
    let memo = row("wallet", "evm:1", Some(RECIPIENT), Some("12345"));
    assert!(PermittedTransfer::to_deposit(&memo, asset()).is_none());
    let not_evm = row("wallet", "solana", Some(RECIPIENT), None);
    assert!(PermittedTransfer::to_deposit(&not_evm, asset()).is_none());
    let bad = row("wallet", "evm:1", Some("0x12"), None);
    assert!(PermittedTransfer::to_deposit(&bad, asset()).is_none());
    let zero = TransferAsset {
        amount: "0".to_owned(),
        ..asset()
    };
    let own = row("wallet", "evm:1", Some(RECIPIENT), None);
    assert!(PermittedTransfer::to_deposit(&own, zero).is_none());
    let made = PermittedTransfer::to_deposit(&own, asset()).expect("made");
    assert_eq!(made.wallet_id(), "wallet");
}
