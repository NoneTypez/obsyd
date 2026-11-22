//! From what a Sui transaction did to the wallet to history rows (N07, ADR 0058): SUI by its change with the gas
//! the wallet paid taken out, each listed coin by its own change and symbol; a storage rebate larger than the gas is
//! SUI in, not a negative fee.

use super::node::{SuiCoinChange, SuiTx};
use super::normalize::rows;
use crate::commands::evm_data::Token;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus};

const USDC: &str = "0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC";

fn listed() -> Vec<Token> {
    vec![Token {
        symbol: "USDC".to_owned(),
        address: USDC.to_owned(),
        decimals: 6,
    }]
}

fn tx(sui: i128, gas: Option<i128>, coins: Vec<SuiCoinChange>) -> SuiTx {
    SuiTx {
        digest: "dig".to_owned(),
        time: 1_795_000_000,
        failed: false,
        gas,
        sui,
        coins,
    }
}

fn usdc(change: i128) -> SuiCoinChange {
    SuiCoinChange {
        coin: USDC.to_owned(),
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
        chain_key: "sui".to_owned(),
        hash: "dig".to_owned(),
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
fn a_send_is_the_amount_out_with_the_gas_apart() {
    let sent = tx(-1_001_747_880, Some(1_747_880), vec![]);
    assert_eq!(
        rows("w1", &sent, &listed()),
        [row(
            TxDirection::Out,
            "SUI",
            "1000000000",
            9,
            Some("1747880")
        )]
    );
}

#[test]
fn a_receipt_without_gas_is_sui_in() {
    let got = tx(2_500_000_000, None, vec![]);
    assert_eq!(
        rows("w1", &got, &listed()),
        [row(TxDirection::In, "SUI", "2500000000", 9, None)]
    );
}

#[test]
fn a_call_that_moved_nothing_is_an_empty_send_with_its_gas_and_keeps_its_failure() {
    let mut failed = tx(-1_009_880, Some(1_009_880), vec![]);
    failed.failed = true;
    let mut expected = row(TxDirection::Out, "SUI", "0", 9, Some("1009880"));
    expected.status = TxStatus::Failed;
    assert_eq!(rows("w1", &failed, &listed()), [expected]);
}

#[test]
fn a_rebate_larger_than_the_gas_is_sui_in_without_a_fee() {
    let rebate = tx(1_500_000, Some(-1_500_000), vec![]);
    assert_eq!(
        rows("w1", &rebate, &listed()),
        [row(TxDirection::In, "SUI", "1500000", 9, None)]
    );
}

#[test]
fn a_listed_coin_is_a_row_of_its_own_and_carries_the_gas_when_sui_did_not_move() {
    let swap = tx(-2_000_000_000, None, vec![usdc(3_000_000)]);
    assert_eq!(
        rows("w1", &swap, &listed()),
        [
            row(TxDirection::Out, "SUI", "2000000000", 9, None),
            row(TxDirection::In, "USDC", "3000000", 6, None),
        ]
    );
    let paid = tx(-900_000, Some(900_000), vec![usdc(-15_500_000)]);
    assert_eq!(
        rows("w1", &paid, &listed()),
        [row(TxDirection::Out, "USDC", "15500000", 6, Some("900000"))]
    );
}

#[test]
fn a_transaction_that_did_nothing_to_the_wallet_is_no_row() {
    assert_eq!(rows("w1", &tx(0, None, vec![]), &listed()), []);
}
