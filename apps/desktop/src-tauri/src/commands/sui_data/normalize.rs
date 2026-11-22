//! From what a Sui transaction did to the wallet to history rows (N07, ADR 0058). SUI is one row by its change with
//! the gas the wallet paid taken out, and that gas as the fee; a storage rebate larger than the gas is no fee, and
//! what it gave back shows as SUI in. Each listed coin is a row of its own by its symbol; other coins are not passed
//! on (Q71). A transaction that moved nothing but cost the wallet gas is an empty outgoing SUI row with the gas, as an
//! EVM call is; when only a listed coin moved, its first row carries the gas.

use super::SuiTx;
use crate::commands::evm_data::Token;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus, iso_utc};
use crate::signer::sui::CHAIN_KEY;

pub const SYMBOL: &str = "SUI";
/// MIST: a billionth of a SUI.
pub const DECIMALS: u32 = 9;

struct Part {
    asset: String,
    decimals: u32,
    change: i128,
}

fn parts(tx: &SuiTx, fee: Option<i128>, listed: &[Token]) -> Vec<Part> {
    let net = tx.sui + fee.unwrap_or(0);
    let coins: Vec<Part> = tx
        .coins
        .iter()
        .filter(|c| c.change != 0)
        .filter_map(|c| {
            let token = listed.iter().find(|t| t.address == c.coin)?;
            Some(Part {
                asset: token.symbol.clone(),
                decimals: token.decimals,
                change: c.change,
            })
        })
        .collect();
    let sui = (net != 0 || (fee.is_some() && coins.is_empty())).then(|| Part {
        asset: SYMBOL.to_owned(),
        decimals: DECIMALS,
        change: net,
    });
    sui.into_iter().chain(coins).collect()
}

/// The rows of one transaction of the wallet.
pub fn rows(wallet_id: &str, tx: &SuiTx, listed: &[Token]) -> Vec<NewTransaction> {
    let paid = tx.gas.filter(|gas| *gas > 0);
    let status = if tx.failed {
        TxStatus::Failed
    } else {
        TxStatus::Confirmed
    };
    let mut fee = paid.map(|mist| Fee {
        raw: mist.to_string(),
        decimals: DECIMALS,
    });
    parts(tx, paid, listed)
        .into_iter()
        .map(|part| NewTransaction {
            wallet_id: wallet_id.to_owned(),
            chain_key: CHAIN_KEY.to_owned(),
            hash: tx.digest.clone(),
            direction: if part.change > 0 {
                TxDirection::In
            } else {
                TxDirection::Out
            },
            asset: part.asset,
            amount_raw: part.change.unsigned_abs().to_string(),
            decimals: part.decimals,
            fee: fee.take(),
            status,
            ts: iso_utc(tx.time.saturating_mul(1000)),
        })
        .collect()
}
