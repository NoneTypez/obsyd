//! From what a TON trace did to the wallet to history rows (N05, ADR 0056): TON by its change with the fee the
//! wallet paid, each jetton by its own change, a listed master by its symbol, another by its bounceable address.

use super::normalize::rows;
use super::{TonTokenChange, TonTx};
use crate::commands::evm_data::Token;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus};

const USDT: &str = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
const USDT_RAW: &str = "0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe";
const OTHER_RAW: &str = "0:5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e";

fn listed() -> Vec<Token> {
    vec![Token {
        symbol: "USDT".to_owned(),
        address: USDT.to_owned(),
        decimals: 6,
    }]
}

fn tx(ton: i128, fee: Option<u64>, tokens: Vec<TonTokenChange>) -> TonTx {
    TonTx {
        hash: "ab".repeat(32),
        time: 1_795_000_000,
        failed: false,
        fee,
        ton,
        tokens,
    }
}

fn change(master: &str, decimals: Option<u32>, change: i128) -> TonTokenChange {
    TonTokenChange {
        master: master.to_owned(),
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
        chain_key: "ton".to_owned(),
        hash: "ab".repeat(32),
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
fn a_ton_transfer_out_carries_the_fee() {
    let rows = rows(
        "w1",
        &tx(-1_500_000_000, Some(2_500_000), vec![]),
        &listed(),
    );
    assert_eq!(
        rows,
        [row(
            TxDirection::Out,
            "TON",
            "1500000000",
            9,
            Some("2500000")
        )]
    );
}

#[test]
fn an_incoming_listed_jetton_is_written_by_its_symbol_and_the_list_decimals() {
    let rows = rows(
        "w1",
        &tx(0, None, vec![change(USDT_RAW, None, 10_000_000)]),
        &listed(),
    );
    assert_eq!(rows, [row(TxDirection::In, "USDT", "10000000", 6, None)]);
}

#[test]
fn another_jetton_is_written_by_its_bounceable_address_with_its_decimals_or_nine() {
    let other = crate::signer::ton::TonAddress::parse(OTHER_RAW)
        .expect("raw")
        .bounceable();
    let given = rows(
        "w1",
        &tx(0, None, vec![change(OTHER_RAW, Some(6), 5000)]),
        &listed(),
    );
    assert_eq!(given, [row(TxDirection::In, &other, "5000", 6, None)]);
    let unknown = rows(
        "w1",
        &tx(0, None, vec![change(OTHER_RAW, None, 5000)]),
        &listed(),
    );
    assert_eq!(unknown, [row(TxDirection::In, &other, "5000", 9, None)]);
}

#[test]
fn ton_and_a_jetton_of_one_trace_are_two_rows_and_the_fee_goes_on_the_first() {
    let trace = tx(
        2_000_000_000,
        Some(100_000),
        vec![change(USDT_RAW, None, -3)],
    );
    assert_eq!(
        rows("w1", &trace, &listed()),
        [
            row(TxDirection::In, "TON", "2000000000", 9, Some("100000")),
            row(TxDirection::Out, "USDT", "3", 6, None),
        ]
    );
    let only_jetton = tx(0, Some(100_000), vec![change(USDT_RAW, None, -3)]);
    assert_eq!(
        rows("w1", &only_jetton, &listed()),
        [row(TxDirection::Out, "USDT", "3", 6, Some("100000"))]
    );
}

#[test]
fn a_call_that_moved_nothing_is_an_empty_out_with_its_fee_and_a_failure_stays_failed() {
    let mut call = tx(0, Some(1_200_000), vec![]);
    call.failed = true;
    let mut expected = row(TxDirection::Out, "TON", "0", 9, Some("1200000"));
    expected.status = TxStatus::Failed;
    assert_eq!(rows("w1", &call, &listed()), [expected]);
    assert!(rows("w1", &tx(0, None, vec![]), &listed()).is_empty());
}
