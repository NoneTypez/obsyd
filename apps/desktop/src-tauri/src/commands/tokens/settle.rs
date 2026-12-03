//! What a refresh does with the tokens a network answered outside the list (N09, ADR 0098), the same for every
//! network: a wallet keeps at most `MAX_FOUND_PER_WALLET` found tokens; a token new to the core is asked about once
//! (at most `META_PER_ROUND` a round, the rest next round) and its symbol and decimals are kept for good; a token
//! nobody can say the decimals of is left out; a kept token the answer no longer names falls to zero.

use std::collections::{BTreeSet, HashMap, HashSet};

use super::{META_PER_ROUND, clean_symbol};
use crate::db::{BalanceUpdate, FoundToken, MAX_FOUND_PER_WALLET, TokenMeta, Wallet};

/// One token a wallet holds outside the list, as the network answered: its name, units (`None`: not read this time,
/// so the row stays as it was) and, when the answer says it, its decimals.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Held {
    pub token: String,
    pub amount: Option<String>,
    pub decimals: Option<u32>,
    /// A Solana mint of the Token-2022 program.
    pub token2022: bool,
}

/// What the chain says a token is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChainMeta {
    pub symbol: Option<String>,
    pub decimals: Option<u32>,
}

/// How a network is asked about tokens: how many a call, and the decimals of a token it does not describe.
#[derive(Debug, Clone, Copy)]
pub struct MetaRule {
    pub per_call: usize,
    pub default_decimals: Option<u32>,
}

/// What the core knew of a network's found tokens before the refresh.
#[derive(Debug, Clone, Default)]
pub struct Known {
    pub chain_key: String,
    pub meta: HashMap<String, TokenMeta>,
    pub held: HashMap<String, BTreeSet<String>>,
}

impl Known {
    pub fn new(chain_key: &str, metas: Vec<TokenMeta>, tracked: Vec<FoundToken>) -> Self {
        let mut known = Self {
            chain_key: chain_key.to_owned(),
            ..Self::default()
        };
        for meta in metas {
            known.meta.insert(meta.token.clone(), meta);
        }
        for found in tracked {
            known
                .held
                .entry(found.wallet_id)
                .or_default()
                .insert(found.token);
        }
        known
    }

    /// The tokens kept for a wallet.
    pub fn kept(&self, wallet_id: &str) -> impl Iterator<Item = &String> {
        self.held.get(wallet_id).into_iter().flatten()
    }
}

/// The rows to write and what to remember.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Settled {
    pub rows: Vec<BalanceUpdate>,
    pub metas: Vec<TokenMeta>,
    pub found: Vec<FoundToken>,
}

/// The tokens each wallet may keep: the ones kept already, then new ones while it has room, in the answer's order.
fn admitted<'a>(known: &Known, wallets: &[Wallet], held: &'a [Vec<Held>]) -> Vec<Vec<&'a Held>> {
    wallets
        .iter()
        .zip(held)
        .map(|(wallet, answer)| {
            let kept = known.held.get(&wallet.id);
            let mut room = MAX_FOUND_PER_WALLET.saturating_sub(kept.map_or(0, BTreeSet::len));
            answer
                .iter()
                .filter(|h| {
                    let old = kept.is_some_and(|k| k.contains(&h.token));
                    let new = !old && room > 0 && h.amount.as_deref().is_some_and(|a| a != "0");
                    room -= usize::from(new);
                    old || new
                })
                .collect()
        })
        .collect()
}

/// What each token new to the core is, asked at most a round's worth; `None` for a token nobody described.
fn described(
    known: &Known,
    admitted: &[Vec<&Held>],
    lookup: &mut dyn FnMut(&[String]) -> Option<Vec<ChainMeta>>,
    rule: MetaRule,
) -> HashMap<String, TokenMeta> {
    let mut seen = HashSet::new();
    let new: Vec<&Held> = admitted
        .iter()
        .flatten()
        .filter(|h| !known.meta.contains_key(&h.token) && seen.insert(h.token.clone()))
        .take(META_PER_ROUND)
        .copied()
        .collect();
    let mut metas = HashMap::new();
    for chunk in new.chunks(rule.per_call.max(1)) {
        let names: Vec<String> = chunk.iter().map(|h| h.token.clone()).collect();
        let answer = lookup(&names).filter(|a| a.len() == names.len());
        for (at, held) in chunk.iter().enumerate() {
            let chain = answer.as_ref().and_then(|a| a.get(at));
            let decimals = held
                .decimals
                .or_else(|| chain.and_then(|c| c.decimals))
                .or(rule.default_decimals);
            let Some(decimals) = decimals.filter(|d| *d <= 255) else {
                continue;
            };
            let symbol = clean_symbol(chain.and_then(|c| c.symbol.as_deref()));
            let program = held.token2022.then(|| "token2022".to_owned());
            let meta = TokenMeta {
                chain_key: known.chain_key.clone(),
                token: held.token.clone(),
                symbol,
                decimals,
                program,
            };
            metas.insert(held.token.clone(), meta);
        }
    }
    metas
}

/// Rows, new metadata and newly kept tokens of a network's answer outside the list.
pub fn settle(
    known: &Known,
    wallets: &[Wallet],
    held: &[Vec<Held>],
    lookup: &mut dyn FnMut(&[String]) -> Option<Vec<ChainMeta>>,
    rule: MetaRule,
) -> Settled {
    let admitted = admitted(known, wallets, held);
    let new_metas = described(known, &admitted, lookup, rule);
    let mut settled = Settled::default();
    for (wallet, tokens) in wallets.iter().zip(&admitted) {
        let row = |token: &str, amount: &str, decimals: u32| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: known.chain_key.clone(),
            asset: token.to_owned(),
            amount_raw: amount.to_owned(),
            decimals,
            keep_zero: false,
        };
        for held in tokens {
            let meta = known
                .meta
                .get(&held.token)
                .or_else(|| new_metas.get(&held.token));
            let (Some(meta), Some(amount)) = (meta, held.amount.as_deref()) else {
                continue;
            };
            settled.rows.push(row(&held.token, amount, meta.decimals));
            if !known.kept(&wallet.id).any(|k| *k == held.token) {
                settled.found.push(FoundToken {
                    wallet_id: wallet.id.clone(),
                    chain_key: known.chain_key.clone(),
                    token: held.token.clone(),
                });
            }
        }
        for gone in known
            .kept(&wallet.id)
            .filter(|k| !tokens.iter().any(|h| &h.token == *k))
        {
            if let Some(meta) = known.meta.get(gone) {
                settled.rows.push(row(gone, "0", meta.decimals));
            }
        }
    }
    let mut metas: Vec<TokenMeta> = new_metas.into_values().collect();
    metas.sort_by(|a, b| a.token.cmp(&b.token));
    settled.metas = metas;
    settled
}
