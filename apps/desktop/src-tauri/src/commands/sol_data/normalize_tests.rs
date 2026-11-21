//! From what a Solana transaction did to the wallet to history rows (N04, ADR 0055): SOL by its net change with the
//! fee when the wallet paid it, each token by its own change, a listed mint by its symbol.

use super::SolTokenChange;
use super::SolTx;
use super::normalize::rows;
use crate::commands::evm_data::Token;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus};

const USDC: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const OTHER_MINT: &str = "586Z7H2vpX9qNhN2T4e9Utugie3ogjbxzGaMtM3E6HR5";

fn listed() -> Vec<Token> {
    vec![Token {
        symbol: "USDC".to_owned(),
        address: USDC.to_owned(),
        decimals: 6,
    }]
}

fn tx(sol: i128, fee: Option<u64>, tokens: Vec<SolTokenChange>) -> SolTx {
    SolTx {
        signature: "sig".to_owned(),
        time: 1_795_000_000,
        failed: false,
        fee,
        sol,
        tokens,
    }
}

fn change(mint: &str, decimals: u32, change: i128) -> SolTokenChange {
    SolTokenChange {
        mint: mint.to_owned(),
        decimals,
        change,
    }
}

fn row(
    direction: TxDirection,
    asset: &str,
    amount: &str,
    decimals: u32,
    fee: Option<&str>,
) -> NewTransaction {
    NewTransaction {
        wallet_id: "w1".to_owned(),
        chain_key: "solana".to_owned(),
        hash: "sig".to_owned(),
        direction,
        asset: asset.to_owned(),
        amount_raw: amount.to_owned(),
        decimals,
        fee: fee.map(|raw| Fee {
            raw: raw.to_owned(),
            decimals: 9,
        }),
        status: TxStatus::Confirmed,
        ts: "2026-11-18T11:06:40Z".to_owned(),
    }
}

#[test]
fn sol_received_from_another_payer_is_incoming_without_a_fee() {
    let got = rows("w1", &tx(1_500_000_000, None, vec![]), &listed());
    assert_eq!(got, [row(TxDirection::In, "SOL", "1500000000", 9, None)]);
}

#[test]
fn sol_sent_by_the_wallet_is_outgoing_by_its_net_change_with_the_fee() {
    let got = rows("w1", &tx(-200_005_000, Some(5000), vec![]), &listed());
    assert_eq!(
        got,
        [row(TxDirection::Out, "SOL", "200000000", 9, Some("5000"))]
    );
}

#[test]
fn a_call_that_moved_nothing_is_an_empty_outgoing_row_with_its_fee_and_status() {
    let mut failed = tx(-5000, Some(5000), vec![]);
    failed.failed = true;
    let mut expected = row(TxDirection::Out, "SOL", "0", 9, Some("5000"));
    expected.status = TxStatus::Failed;
    assert_eq!(rows("w1", &failed, &listed()), [expected]);
}

#[test]
fn tokens_are_rows_of_their_own_and_carry_the_fee_when_sol_did_not_move() {
    let sent = tx(-5000, Some(5000), vec![change(USDC, 6, -10_000_000)]);
    assert_eq!(
        rows("w1", &sent, &listed()),
        [row(TxDirection::Out, "USDC", "10000000", 6, Some("5000"))]
    );
    let received = tx(
        0,
        None,
        vec![change(USDC, 6, 25_000_000), change(OTHER_MINT, 0, 1000)],
    );
    assert_eq!(
        rows("w1", &received, &listed()),
        [
            row(TxDirection::In, "USDC", "25000000", 6, None),
            row(TxDirection::In, OTHER_MINT, "1000", 0, None),
        ]
    );
}

#[test]
fn a_swap_keeps_the_fee_on_the_sol_row() {
    let swap = tx(
        -1_000_005_000,
        Some(5000),
        vec![change(USDC, 6, 150_000_000)],
    );
    assert_eq!(
        rows("w1", &swap, &listed()),
        [
            row(TxDirection::Out, "SOL", "1000000000", 9, Some("5000")),
            row(TxDirection::In, "USDC", "150000000", 6, None),
        ]
    );
}

#[test]
fn a_listed_mint_with_other_decimals_than_the_list_keeps_the_mint_as_its_name() {
    let odd = tx(0, None, vec![change(USDC, 9, 5)]);
    assert_eq!(
        rows("w1", &odd, &listed()),
        [row(TxDirection::In, USDC, "5", 9, None)]
    );
}
