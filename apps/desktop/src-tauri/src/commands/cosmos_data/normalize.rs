//! From what a Cosmos transaction did to the wallet to history rows (N06, ADR 0057). ATOM is one row by its change
//! (the fee apart) with the fee when the wallet paid one. A transaction that moved nothing but cost the wallet a fee (a
//! failure, a vote) is an empty outgoing row with the fee, as an EVM call is; one that neither moved uatom nor cost
//! the wallet anything (an IBC coin only) is no row.

use super::CosmosTx;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus, iso_utc};
use crate::signer::cosmos::CHAIN_KEY;

pub const SYMBOL: &str = "ATOM";
/// uatom: a millionth of an ATOM.
pub const DECIMALS: u32 = 6;

/// The rows of one transaction of the wallet: none or one.
pub fn rows(wallet_id: &str, tx: &CosmosTx) -> Vec<NewTransaction> {
    if tx.atom == 0 && tx.fee.is_none() {
        return Vec::new();
    }
    vec![NewTransaction {
        wallet_id: wallet_id.to_owned(),
        chain_key: CHAIN_KEY.to_owned(),
        hash: tx.hash.clone(),
        direction: if tx.atom > 0 {
            TxDirection::In
        } else {
            TxDirection::Out
        },
        asset: SYMBOL.to_owned(),
        amount_raw: tx.atom.unsigned_abs().to_string(),
        decimals: DECIMALS,
        fee: tx.fee.map(|uatom| Fee {
            raw: uatom.to_string(),
            decimals: DECIMALS,
        }),
        status: if tx.failed {
            TxStatus::Failed
        } else {
            TxStatus::Confirmed
        },
        ts: iso_utc(tx.time.saturating_mul(1000)),
    }]
}
