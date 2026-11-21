//! From what a Solana transaction did to the wallet to history rows (N04, ADR 0055). SOL is one row by its net
//! change (the fee taken out) with the fee when the wallet paid it; each token is a row of its own, a listed mint by
//! its symbol, another by its mint. A transaction that moved nothing but cost the wallet its fee (a program call,
//! a failure) is an empty outgoing SOL row with the fee, as an EVM call is; when only tokens moved, the first token
//! row carries the fee.

use super::{SolTokenChange, SolTx};
use crate::commands::evm_data::Token;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus, iso_utc};
use crate::signer::solana::CHAIN_KEY;

pub const SYMBOL: &str = "SOL";
pub const DECIMALS: u32 = 9;

struct Part {
    asset: String,
    decimals: u32,
    change: i128,
}

/// The symbol of a listed mint with the list's decimals; any other mint by its address.
fn token(change: &SolTokenChange, listed: &[Token]) -> Part {
    let symbol = listed
        .iter()
        .find(|t| t.address == change.mint && t.decimals == change.decimals);
    Part {
        asset: symbol.map_or_else(|| change.mint.clone(), |t| t.symbol.clone()),
        decimals: change.decimals,
        change: change.change,
    }
}

fn parts(tx: &SolTx, listed: &[Token]) -> Vec<Part> {
    let net = tx.sol + tx.fee.map_or(0, i128::from);
    let tokens = tx.tokens.iter().filter(|t| t.change != 0);
    let sol =
        (net != 0 || (tx.fee.is_some() && tx.tokens.iter().all(|t| t.change == 0))).then(|| Part {
            asset: SYMBOL.to_owned(),
            decimals: DECIMALS,
            change: net,
        });
    sol.into_iter()
        .chain(tokens.map(|t| token(t, listed)))
        .collect()
}

/// The rows of one transaction of the wallet.
pub fn rows(wallet_id: &str, tx: &SolTx, listed: &[Token]) -> Vec<NewTransaction> {
    let status = if tx.failed {
        TxStatus::Failed
    } else {
        TxStatus::Confirmed
    };
    let mut fee = tx.fee.map(|lamports| Fee {
        raw: lamports.to_string(),
        decimals: DECIMALS,
    });
    parts(tx, listed)
        .into_iter()
        .map(|part| NewTransaction {
            wallet_id: wallet_id.to_owned(),
            chain_key: CHAIN_KEY.to_owned(),
            hash: tx.signature.clone(),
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
