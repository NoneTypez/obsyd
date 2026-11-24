//! Refreshing exchange balances (E04, ADR 0062). The vault lock is held only to open the database; the sidecar is
//! asked outside it, so its `sign_exchange_request` reaches the vault meanwhile. The exchanges are read at the same
//! time, the accounts of one exchange one after another (no burst at an exchange). An account that answers replaces
//! its stored assets; one that fails, or answers an amount that is not a plain number, keeps them and is marked, so
//! its exchange reads «not responding» until a read succeeds. The value in USD comes after, with the prices.
//! OKX and KuCoin are read twice, the trading and then the funding account (E10, ADR 0068), stored as one read.

use std::thread;

use super::flow::{from_db, from_vault};
use super::node::ExchangeNode;
use super::{ExchangeError, SpotBalance};
use crate::commands::VaultHandle;
use crate::db::{Database, ExchangeAsset, ExchangeBalances, ExchangeWallet, Exchanges};
use crate::signer::exchange::{ExchangeId, has_transfers};
use crate::vault::{VaultError, VaultEvent, VaultState};

/// What one refresh of exchange balances did: assets stored, the exchanges asked (in the order of `ExchangeId::ALL`)
/// and those of them where some account did not answer.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ExchangeReport {
    pub written: u32,
    pub read: Vec<ExchangeId>,
    pub failed: Vec<ExchangeId>,
}

/// The name of an exchange as the connection indicator and a refresh report show it.
pub fn exchange_name(exchange: ExchangeId) -> &'static str {
    match exchange {
        ExchangeId::Binance => "Binance",
        ExchangeId::Bybit => "Bybit",
        ExchangeId::Okx => "OKX",
        ExchangeId::Kucoin => "KuCoin",
        ExchangeId::Gate => "Gate",
        ExchangeId::Mexc => "MEXC",
        ExchangeId::Bingx => "BingX",
        ExchangeId::Htx => "HTX",
    }
}

/// The database of an unlocked vault.
pub(super) fn open_database(
    vault: &VaultHandle,
) -> (Result<Database, ExchangeError>, Vec<VaultEvent>) {
    let (result, events) = vault.call(|v| match v.status()? {
        VaultState::Unlocked => Ok(v.store_mut().database()),
        _ => Err(VaultError::Locked),
    });
    (result.map_err(from_vault), events)
}

fn assets_of(balances: &[SpotBalance]) -> Option<Vec<ExchangeAsset>> {
    balances
        .iter()
        .map(|b| ExchangeAsset::parse(&b.asset, &b.free, &b.locked))
        .collect()
}

type Read = (Vec<ExchangeAsset>, Option<Vec<ExchangeAsset>>);

/// The trading account and, on OKX and KuCoin, the funding account (E10, ADR 0068), one after the other; none when
/// either does not answer whole.
fn read_account(
    node: &(dyn ExchangeNode + Sync),
    exchange: ExchangeId,
    account: &str,
) -> Option<Read> {
    let trading = node
        .balances(exchange, account)
        .ok()
        .and_then(|b| assets_of(&b))?;
    if !has_transfers(exchange) {
        return Some((trading, None));
    }
    let funding = node
        .funding(exchange, account)
        .ok()
        .and_then(|b| assets_of(&b))?;
    Some((trading, Some(funding)))
}

/// Reads the accounts of one exchange in turn; `(written, every account answered)`.
fn read_exchange(
    database: &Database,
    node: &(dyn ExchangeNode + Sync),
    exchange: ExchangeId,
    accounts: &[String],
    now: &str,
) -> Result<(u32, bool), ExchangeError> {
    let store = ExchangeBalances::new(database.clone());
    let (mut written, mut whole) = (0_u32, true);
    for account in accounts {
        match read_account(node, exchange, account) {
            Some((trading, funding)) => {
                let mut reads = vec![(ExchangeWallet::Trading, &trading[..])];
                if let Some(funding) = &funding {
                    reads.push((ExchangeWallet::Funding, &funding[..]));
                }
                let stored = store
                    .replace_wallets(account, &reads, now)
                    .map_err(from_db)?;
                written += u32::try_from(stored).unwrap_or(u32::MAX);
            }
            None => {
                store.mark_failed(account, now).map_err(from_db)?;
                whole = false;
            }
        }
    }
    Ok((written, whole))
}

/// Reads the spot balances of every account (of `only`, when named) and stores them.
pub fn refresh_exchanges_with(
    vault: &VaultHandle,
    node: &(dyn ExchangeNode + Sync),
    only: Option<ExchangeId>,
    now: &str,
) -> (Result<ExchangeReport, ExchangeError>, Vec<VaultEvent>) {
    let (database, events) = open_database(vault);
    let report = database.and_then(|database| {
        let mut asked: Vec<(ExchangeId, Vec<String>)> = Vec::new();
        for exchange in ExchangeId::ALL
            .into_iter()
            .filter(|e| only.is_none_or(|o| o == *e))
        {
            let accounts = Exchanges::new(database.clone())
                .accounts_of(exchange.as_str())
                .map_err(from_db)?;
            if !accounts.is_empty() {
                asked.push((exchange, accounts.into_iter().map(|a| a.id).collect()));
            }
        }
        let results: Vec<Result<(u32, bool), ExchangeError>> = thread::scope(|scope| {
            let reads: Vec<_> = asked
                .iter()
                .map(|(exchange, accounts)| {
                    let database = &database;
                    scope.spawn(move || read_exchange(database, node, *exchange, accounts, now))
                })
                .collect();
            reads
                .into_iter()
                .map(|read| read.join().unwrap_or(Err(ExchangeError::Refused)))
                .collect()
        });
        let mut report = ExchangeReport::default();
        for ((exchange, _), result) in asked.iter().zip(results) {
            let (written, whole) = result?;
            report.written += written;
            report.read.push(*exchange);
            if !whole {
                report.failed.push(*exchange);
            }
        }
        Ok(report)
    });
    (report, events)
}
