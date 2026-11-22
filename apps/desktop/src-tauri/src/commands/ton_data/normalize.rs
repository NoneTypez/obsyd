//! From what a TON trace did to the wallet to history rows (N05, ADR 0056). TON is one row by its change (fees are
//! apart) with the fee when the wallet's own transactions paid one; each jetton is a row of its own, a listed master
//! by its symbol and the list's decimals, another by its bounceable address with the decimals the API knows (9 by
//! TEP-64 when it does not say). A trace that moved nothing but cost the wallet a fee (a contract call, a failure) is
//! an empty outgoing TON row with the fee, as an EVM call is; when only jettons moved, the first jetton row carries
//! the fee.

use super::{TonTokenChange, TonTx};
use crate::commands::evm_data::Token;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus, iso_utc};
use crate::signer::ton::{CHAIN_KEY, TonAddress};

pub const SYMBOL: &str = "TON";
pub const DECIMALS: u32 = 9;
/// TEP-64: the decimals of a jetton whose metadata names none.
const JETTON_DECIMALS: u32 = 9;

struct Part {
    asset: String,
    decimals: u32,
    change: i128,
}

/// The raw form of a listed master, to compare with what the API names.
fn raw_of(token: &Token) -> Option<String> {
    TonAddress::parse(&token.address).ok().map(|a| a.raw())
}

fn jetton(change: &TonTokenChange, listed: &[Token]) -> Part {
    let token = listed
        .iter()
        .find(|t| raw_of(t).as_deref() == Some(change.master.as_str()));
    let bounceable = || {
        TonAddress::parse(&change.master).map_or_else(|_| change.master.clone(), |a| a.bounceable())
    };
    Part {
        asset: token.map_or_else(bounceable, |t| t.symbol.clone()),
        decimals: token.map_or(change.decimals.unwrap_or(JETTON_DECIMALS), |t| t.decimals),
        change: change.change,
    }
}

fn parts(tx: &TonTx, listed: &[Token]) -> Vec<Part> {
    let jettons: Vec<&TonTokenChange> = tx.tokens.iter().filter(|t| t.change != 0).collect();
    let ton = (tx.ton != 0 || (tx.fee.is_some() && jettons.is_empty())).then(|| Part {
        asset: SYMBOL.to_owned(),
        decimals: DECIMALS,
        change: tx.ton,
    });
    ton.into_iter()
        .chain(jettons.into_iter().map(|t| jetton(t, listed)))
        .collect()
}

/// The rows of one trace of the wallet.
pub fn rows(wallet_id: &str, tx: &TonTx, listed: &[Token]) -> Vec<NewTransaction> {
    let status = if tx.failed {
        TxStatus::Failed
    } else {
        TxStatus::Confirmed
    };
    let mut fee = tx.fee.map(|nanotons| Fee {
        raw: nanotons.to_string(),
        decimals: DECIMALS,
    });
    parts(tx, listed)
        .into_iter()
        .map(|part| NewTransaction {
            wallet_id: wallet_id.to_owned(),
            chain_key: CHAIN_KEY.to_owned(),
            hash: tx.hash.clone(),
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
