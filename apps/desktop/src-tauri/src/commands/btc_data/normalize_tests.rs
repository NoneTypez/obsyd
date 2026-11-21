//! From the sums of a Bitcoin transaction to a history row (N03, ADR 0054): direction, amount, fee, status, time.

use super::BtcTx;
use super::normalize::row;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus};

const NOW: &str = "2026-11-21T12:00:00Z";

fn tx(received: u64, spent: u64, fee: u64, confirmed: bool) -> BtcTx {
    BtcTx {
        txid: "ab".repeat(32),
        confirmed,
        time: confirmed.then_some(1_795_000_000),
        fee,
        received,
        spent,
    }
}

fn expected(direction: TxDirection, amount: &str, fee: Option<&str>) -> NewTransaction {
    NewTransaction {
        wallet_id: "w1".to_owned(),
        chain_key: "bitcoin".to_owned(),
        hash: "ab".repeat(32),
        direction,
        asset: "BTC".to_owned(),
        amount_raw: amount.to_owned(),
        decimals: 8,
        fee: fee.map(|raw| Fee {
            raw: raw.to_owned(),
            decimals: 8,
        }),
        status: TxStatus::Confirmed,
        ts: "2026-11-18T11:06:40Z".to_owned(),
    }
}

#[test]
fn nothing_spent_is_incoming_without_a_fee() {
    let got = row("w1", &tx(10_001, 0, 1000, true), NOW);
    assert_eq!(got, expected(TxDirection::In, "10001", None));
}

#[test]
fn what_left_for_others_is_outgoing_with_the_fee() {
    let got = row("w1", &tx(30_000, 100_000, 1000, true), NOW);
    assert_eq!(got, expected(TxDirection::Out, "69000", Some("1000")));
}

#[test]
fn coins_back_to_the_wallet_minus_the_fee_are_a_self_transfer() {
    let got = row("w1", &tx(49_000, 50_000, 1000, true), NOW);
    assert_eq!(
        got,
        expected(TxDirection::SelfTransfer, "49000", Some("1000"))
    );
}

#[test]
fn more_back_than_spent_is_incoming_by_the_difference() {
    let got = row("w1", &tx(80_000, 50_000, 1000, true), NOW);
    assert_eq!(got, expected(TxDirection::In, "30000", None));
}

#[test]
fn an_unconfirmed_one_is_pending_at_the_fetch_time() {
    let got = row("w1", &tx(10_001, 0, 1000, false), NOW);
    assert_eq!(got.status, TxStatus::Pending);
    assert_eq!(got.ts, NOW);
}
