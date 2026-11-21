//! From the sums of a transaction to a history row (N03, ADR 0054). Nothing spent is incoming; what left for
//! other addresses beyond the fee is outgoing with the fee; coins that came back are a self transfer (the fee is
//! what the wallet lost); more back than spent (someone else paid in too) is incoming by the difference.

use super::BtcTx;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus, iso_utc};
use crate::signer::bitcoin::CHAIN_KEY;

pub const SYMBOL: &str = "BTC";
pub const DECIMALS: u32 = 8;

fn shape(tx: &BtcTx) -> (TxDirection, u64, Option<u64>) {
    if tx.spent == 0 {
        return (TxDirection::In, tx.received, None);
    }
    let kept = tx.received.saturating_add(tx.fee);
    if tx.spent > kept {
        (TxDirection::Out, tx.spent - kept, Some(tx.fee))
    } else if tx.received > tx.spent {
        (TxDirection::In, tx.received - tx.spent, None)
    } else {
        (
            TxDirection::SelfTransfer,
            tx.received,
            Some(tx.spent - tx.received),
        )
    }
}

/// The row of one transaction of the wallet; an unconfirmed one is pending at the fetch time.
pub fn row(wallet_id: &str, tx: &BtcTx, now: &str) -> NewTransaction {
    let (direction, amount, fee) = shape(tx);
    let (status, ts) = match tx.time {
        Some(seconds) if tx.confirmed => {
            (TxStatus::Confirmed, iso_utc(seconds.saturating_mul(1000)))
        }
        _ => (TxStatus::Pending, now.to_owned()),
    };
    NewTransaction {
        wallet_id: wallet_id.to_owned(),
        chain_key: CHAIN_KEY.to_owned(),
        hash: tx.txid.clone(),
        direction,
        asset: SYMBOL.to_owned(),
        amount_raw: amount.to_string(),
        decimals: DECIMALS,
        fee: fee.map(|fee| Fee {
            raw: fee.to_string(),
            decimals: DECIMALS,
        }),
        status,
        ts,
    }
}
