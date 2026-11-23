//! What the transfer dialog offers (E06): read from the stored data, nothing is asked of an exchange.
//!
//! A token is an asset in one network. A deposit offers what the chosen wallets hold in the networks the core
//! can send in (EVM, W07); a withdrawal offers what the paying account has free, in every network some recipient
//! lives in and the core knows the asset in (its coin, or a token of the core's list) — so a withdrawal always
//! lands where the wallet's balances are read.

use std::cmp::Ordering;

use super::scope::{Events, Network, Scope, TokenOption, from_db, networks, open, read};
use super::{
    ExchangeTransferError as Error, TransferAccount, TransferDirection, TransferExchange,
    TransferOptions, TransferScope, TransferToken,
};
use crate::commands::VaultHandle;
use crate::commands::exchanges::{exchange_name, rights_of};
use crate::commands::spot::math::{Amount, is_zero};
use crate::commands::wallets::TokenAmount;
use crate::db::decimal::{DecimalSum, compare_decimals};
use crate::db::{ExchangeBalances, ExchangeKind, ExchangeOverview, Usd, WalletDetail};
use crate::signer::evm::CHAIN_KEY as EVM;
use crate::signer::exchange::{ExchangeId, has_withdrawals};

/// A token and the value it is ordered by.
struct Valued {
    token: TokenOption,
    usd: Option<Amount>,
}

/// More valuable first; without a value last, by name.
fn by_value(a: &Valued, b: &Valued) -> Ordering {
    match (&a.usd, &b.usd) {
        (Some(x), Some(y)) => compare_decimals((&y.0, y.1), (&x.0, x.1)),
        (Some(_), None) => Ordering::Less,
        (None, Some(_)) => Ordering::Greater,
        (None, None) => a.token.asset.cmp(&b.token.asset),
    }
}

fn add(sum: &mut Option<Amount>, usd: Option<&Usd>) {
    let Some(usd) = usd else { return };
    let mut total = DecimalSum::default();
    if let Some((raw, decimals)) = sum.as_ref() {
        total.add(raw, *decimals);
    }
    total.add(&usd.raw, usd.decimals);
    *sum = total.raw();
}

/// What the wallets hold in the networks the core can send in.
fn deposit_tokens(scope: &Scope, networks: &[Network]) -> Result<Vec<Valued>, Error> {
    let detail = WalletDetail::new(scope.database.clone());
    let single = scope.wallets.len() == 1;
    let mut found: Vec<Valued> = Vec::new();
    for wallet in &scope.wallets {
        for held in detail.assets(&wallet.id).map_err(from_db)? {
            let amount = (held.amount_raw.clone(), held.decimals);
            let network = networks
                .iter()
                .find(|network| network.key == held.chain_key && network.family == EVM);
            let (Some(network), false) = (network, is_zero(&amount)) else {
                continue;
            };
            let Some(decimals) = network.decimals_of(&held.asset) else {
                continue;
            };
            let at = found
                .iter()
                .position(|v| v.token.asset == held.asset && v.token.network.key == network.key);
            let at = at.unwrap_or_else(|| {
                found.push(Valued {
                    token: TokenOption {
                        asset: held.asset.clone(),
                        network: network.clone(),
                        decimals,
                        available: single.then(|| amount.clone()),
                    },
                    usd: None,
                });
                found.len() - 1
            });
            add(&mut found[at].usd, held.usd.as_ref());
        }
    }
    Ok(found)
}

/// What the account has free, in every network a recipient can take it in.
fn withdraw_tokens(scope: &Scope, networks: &[Network]) -> Result<Vec<Valued>, Error> {
    let holdings = ExchangeBalances::new(scope.database.clone())
        .of_account(&scope.account.id)
        .map_err(from_db)?;
    let mut found = Vec::new();
    for holding in holdings.holdings {
        if is_zero(&holding.free) {
            continue;
        }
        for network in networks {
            let lives = scope.wallets.iter().any(|w| w.chain_key == network.family);
            let (Some(decimals), true) = (network.decimals_of(&holding.asset), lives) else {
                continue;
            };
            let mut usd = None;
            add(&mut usd, holding.usd.as_ref());
            found.push(Valued {
                token: TokenOption {
                    asset: holding.asset.clone(),
                    network: network.clone(),
                    decimals,
                    available: Some(holding.free.clone()),
                },
                usd,
            });
        }
    }
    Ok(found)
}

/// The tokens of the transfer, the most valuable first; a stable order, so the networks of one asset keep theirs.
pub(super) fn tokens(scope: &Scope) -> Result<Vec<TokenOption>, Error> {
    let networks = networks();
    let mut found = match scope.direction {
        TransferDirection::Deposit => deposit_tokens(scope, &networks)?,
        TransferDirection::Withdraw => withdraw_tokens(scope, &networks)?,
    };
    found.sort_by(by_value);
    Ok(found.into_iter().map(|valued| valued.token).collect())
}

/// The connected exchanges in the order of the core; one that does not answer, or has no withdrawals in the
/// core, cannot pay out.
fn exchanges(scope: &Scope) -> Result<Vec<TransferExchange>, Error> {
    let connected = ExchangeOverview::new(scope.database.clone())
        .read()
        .map_err(from_db)?
        .exchanges;
    let withdraw = scope.direction == TransferDirection::Withdraw;
    Ok(ExchangeId::ALL
        .into_iter()
        .filter(|id| !withdraw || has_withdrawals(*id))
        .filter(|id| {
            connected
                .iter()
                .any(|summary| summary.exchange == id.as_str() && !(withdraw && summary.down))
        })
        .map(|id| TransferExchange {
            id: id.as_str().to_owned(),
            name: exchange_name(id).to_owned(),
        })
        .collect())
}

fn token_row(token: &TokenOption, all: &[TokenOption]) -> TransferToken {
    let same = all
        .iter()
        .filter(|other| other.asset == token.asset)
        .count();
    TransferToken {
        key: token.key(),
        asset: token.asset.clone(),
        network: token.network.name.clone(),
        shows_network: same > 1,
        decimals: token.decimals,
        available: token
            .available
            .clone()
            .map(|(raw, decimals)| TokenAmount { raw, decimals }),
    }
}

fn options_of(scope: &Scope) -> Result<TransferOptions, Error> {
    let tokens = tokens(scope)?;
    let withdraw = scope.direction == TransferDirection::Withdraw;
    let accounts = scope
        .accounts
        .iter()
        .map(|account| TransferAccount {
            id: account.id.clone(),
            label: account.label.clone(),
            main: account.kind == ExchangeKind::Main,
        })
        .collect();
    Ok(TransferOptions {
        wallets: u32::try_from(scope.wallets.len()).unwrap_or(u32::MAX),
        wallet_label: match scope.wallets.as_slice() {
            [only] => Some(only.label.clone()),
            _ => None,
        },
        exchanges: exchanges(scope)?,
        accounts,
        account_id: withdraw.then(|| scope.account.id.clone()),
        withdraw_right: withdraw
            .then(|| rights_of(&scope.account.permissions).withdraw)
            .flatten(),
        supported: !withdraw || has_withdrawals(scope.exchange),
        tokens: tokens
            .iter()
            .map(|token| token_row(token, &tokens))
            .collect(),
    })
}

pub fn options_with(
    vault: &VaultHandle,
    request: &TransferScope,
) -> (Result<TransferOptions, Error>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events)
        .and_then(|database| read(&database, request))
        .and_then(|scope| options_of(&scope));
    (result, events)
}
