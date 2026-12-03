//! One refresh round of the tokens outside the list (N09, ADR 0098). Before the sources are asked at the same time,
//! the core reads what it knew of each network (`Context`); each source's answer is then settled the same way
//! (`settle`). EVM has no "every token" read: it asks the tokens a wallet keeps and, in a discovery round, the
//! contracts that came in to it in the stored history. Solana asks Token-2022 accounts in a discovery round and of
//! the wallets that keep such a mint, so an ordinary refresh costs no more requests than before.

use super::node::FoundNode;
use super::settle::{ChainMeta, Held, Known, MetaRule, Settled, settle};
use crate::commands::net::{Source, SourceKind};
use crate::db::{Database, DbError, FoundTokens, Settings, TokenCandidate, Wallet, ms_from_iso};
use crate::signer::evm::EvmAddress;
use crate::signer::ton::TonAddress;

/// How often every wallet is searched for new tokens (the daily discovery).
pub const DISCOVERY_PERIOD_MS: u64 = 24 * 60 * 60 * 1000;
const DISCOVERED_AT: &str = "tokens.discovered_at";
/// Pairs per `evm.tokenBalances` call (the sidecar takes at most 500).
const EVM_PAIRS: usize = 500;

/// What the core knew of a network before the round.
#[derive(Debug, Clone, Default)]
pub struct Context {
    pub known: Known,
    /// EVM: contracts that came in to the selected wallets and are not kept yet (discovery rounds only).
    pub candidates: Vec<TokenCandidate>,
    /// Solana: the wallets whose Token-2022 accounts are read.
    pub wide: Vec<String>,
}

/// Whether the daily discovery is due: never ran, or ran a period ago.
pub fn discovery_due(database: &Database, now: &str) -> Result<bool, DbError> {
    let last = Settings::new(database.clone()).get(DISCOVERED_AT)?;
    let last = last.as_deref().and_then(ms_from_iso);
    let now = ms_from_iso(now).unwrap_or(0);
    Ok(last.is_none_or(|last| now >= last.saturating_add(DISCOVERY_PERIOD_MS)))
}

pub fn discovered(database: &Database, now: &str) -> Result<(), DbError> {
    Settings::new(database.clone()).set(DISCOVERED_AT, now)
}

/// What the core knew of the source's network, for the selected wallets.
pub fn context(
    database: &Database,
    source: &Source,
    wallets: &[Wallet],
    discover: bool,
) -> Result<Context, DbError> {
    let key = source.network_key();
    let store = FoundTokens::new(database.clone());
    let metas: Vec<_> = store.meta(&key)?.into_values().collect();
    let known = Known::new(&key, metas, store.tracked(&key)?);
    let mut context = Context {
        known,
        ..Context::default()
    };
    let selected = |id: &str| wallets.iter().any(|w| w.id == id);
    match source.kind {
        SourceKind::Evm if discover => {
            context.candidates = store
                .candidates(&key)?
                .into_iter()
                .filter(|c| {
                    selected(&c.found.wallet_id) && EvmAddress::parse(&c.found.token).is_ok()
                })
                .collect();
        }
        SourceKind::Solana => {
            let newer = |w: &Wallet| {
                context.known.kept(&w.id).any(|token| {
                    let meta = context.known.meta.get(token);
                    meta.is_some_and(|m| m.program.as_deref() == Some("token2022"))
                })
            };
            let wide = wallets.iter().filter(|w| discover || newer(w));
            context.wide = wide.map(|w| w.address.clone()).collect();
        }
        _ => {}
    }
    Ok(context)
}

/// The EVM pairs to ask: every kept token of each wallet, then its candidates.
fn evm_pairs<'a>(context: &'a Context, wallets: &'a [Wallet]) -> Vec<(usize, String, Option<u32>)> {
    let mut pairs = Vec::new();
    for (at, wallet) in wallets.iter().enumerate() {
        for token in context.known.kept(&wallet.id) {
            pairs.push((at, token.clone(), None));
        }
        let mine = context
            .candidates
            .iter()
            .filter(|c| c.found.wallet_id == wallet.id);
        for candidate in mine {
            pairs.push((at, candidate.found.token.clone(), Some(candidate.decimals)));
        }
    }
    pairs
}

/// The EVM tokens of the wallets outside the list: kept ones and candidates, by exact (wallet, contract) pairs. A
/// call that fails leaves those pairs unread (their rows stay as they were).
fn evm_held(
    node: &dyn FoundNode,
    source: &Source,
    wallets: &[Wallet],
    context: &Context,
) -> Vec<Vec<Held>> {
    let pairs = evm_pairs(context, wallets);
    let mut held: Vec<Vec<Held>> = vec![Vec::new(); wallets.len()];
    for chunk in pairs.chunks(EVM_PAIRS) {
        let asked: Vec<(String, String)> = chunk
            .iter()
            .map(|(at, token, _)| (wallets[*at].address.clone(), token.clone()))
            .collect();
        let amounts = node.evm_token_balances(&source.rpc_url, &asked).ok();
        for (n, (at, token, decimals)) in chunk.iter().enumerate() {
            let amount = amounts.as_ref().and_then(|a| a.get(n).cloned().flatten());
            held[*at].push(Held {
                token: token.clone(),
                amount,
                decimals: *decimals,
                token2022: false,
            });
        }
    }
    held
}

/// Settles a source's tokens outside the list: `others` as the network answered them (EVM reads its own).
pub fn found(
    node: &dyn FoundNode,
    source: &Source,
    wallets: &[Wallet],
    context: &Context,
    others: Option<Vec<Vec<Held>>>,
) -> Settled {
    let url = &source.rpc_url;
    let (held, rule) = match source.kind {
        SourceKind::Evm => (evm_held(node, source, wallets, context), rule(100, None)),
        SourceKind::Solana | SourceKind::Ton | SourceKind::Sui => {
            let Some(others) = others else {
                return Settled::default();
            };
            let rule = match source.kind {
                SourceKind::Solana => rule(100, None),
                SourceKind::Ton => rule(50, Some(9)),
                _ => rule(50, None),
            };
            (others, rule)
        }
        SourceKind::Bitcoin | SourceKind::Cosmos => return Settled::default(),
    };
    let mut lookup = |tokens: &[String]| -> Option<Vec<ChainMeta>> {
        match source.kind {
            SourceKind::Evm => node.evm_token_meta(url, tokens).ok(),
            SourceKind::Solana => node.sol_mint_meta(url, tokens).ok(),
            SourceKind::Ton => {
                let raw: Option<Vec<String>> = tokens
                    .iter()
                    .map(|t| TonAddress::parse(t).ok().map(|a| a.raw()))
                    .collect();
                node.ton_jetton_meta(url, &raw?).ok()
            }
            SourceKind::Sui => node.sui_coin_meta(url, tokens).ok(),
            SourceKind::Bitcoin | SourceKind::Cosmos => None,
        }
    };
    settle(&context.known, wallets, &held, &mut lookup, rule)
}

const fn rule(per_call: usize, default_decimals: Option<u32>) -> MetaRule {
    MetaRule {
        per_call,
        default_decimals,
    }
}
