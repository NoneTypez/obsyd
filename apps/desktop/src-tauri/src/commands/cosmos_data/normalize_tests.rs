//! From what a Cosmos transaction did to the wallet to history rows (N06, ADR 0057): one ATOM row by its change with
//! the fee the wallet paid; a transaction that moved nothing but cost a fee is an empty outgoing row; one that neither
//! moved uatom nor cost the wallet anything (an IBC coin only) is no row.

use super::CosmosTx;
use super::normalize::rows;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus};

fn tx(atom: i128, fee: Option<u64>, failed: bool) -> CosmosTx {
    CosmosTx {
        hash: "ab".repeat(32),
        time: 1_795_000_000,
        failed,
        fee,
        atom,
    }
}

fn row(
    direction: TxDirection,
    amount: &str,
    fee: Option<&str>,
    status: TxStatus,
) -> NewTransaction {
    NewTransaction {
        wallet_id: "w1".to_owned(),
        chain_key: "cosmos".to_owned(),
        hash: "ab".repeat(32),
        direction,
        asset: "ATOM".to_owned(),
        amount_raw: amount.to_owned(),
        decimals: 6,
        fee: fee.map(|raw| Fee {
            raw: raw.to_owned(),
            decimals: 6,
        }),
        status,
        ts: "2026-11-18T11:06:40Z".to_owned(),
    }
}

#[test]
fn a_transfer_out_is_one_row_with_the_fee() {
    assert_eq!(
        rows("w1", &tx(-500_000, Some(5000), false)),
        [row(
            TxDirection::Out,
            "500000",
            Some("5000"),
            TxStatus::Confirmed
        )]
    );
}

#[test]
fn rewards_in_keep_the_fee_the_wallet_paid_to_withdraw_them() {
    assert_eq!(
        rows("w1", &tx(4_513_770, Some(4464), false)),
        [row(
            TxDirection::In,
            "4513770",
            Some("4464"),
            TxStatus::Confirmed
        )]
    );
    assert_eq!(
        rows("w1", &tx(2_000_000, None, false)),
        [row(TxDirection::In, "2000000", None, TxStatus::Confirmed)]
    );
}

#[test]
fn a_failed_transaction_is_an_empty_outgoing_row_with_its_fee() {
    assert_eq!(
        rows("w1", &tx(0, Some(3000), true)),
        [row(TxDirection::Out, "0", Some("3000"), TxStatus::Failed)]
    );
}

#[test]
fn a_transaction_that_moved_no_atom_and_cost_nothing_is_no_row() {
    assert!(rows("w1", &tx(0, None, false)).is_empty());
}
