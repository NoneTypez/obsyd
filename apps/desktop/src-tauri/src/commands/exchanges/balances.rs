//! Refreshing exchange balances (E04, ADR 0062). The vault lock is held only to open the database; the sidecar is
//! asked outside it, so its `sign_exchange_request` reaches the vault meanwhile. The exchanges are read at the same
//! time, the accounts of one exchange one after another (no burst at an exchange). An account that answers replaces
//! its stored assets; one that fails, or answers an amount that is not a plain number, keeps them and is marked, so
//! its exchange reads «not responding» until a read succeeds. The value in USD comes after, with the prices.
//! OKX and KuCoin are read twice, the trading and then the funding account (E10, ADR 0068), stored as one read.

use std::thread;

use super::adapter_balances::read_own;
use super::adapter_list::{adapter_name, installed_adapters};
use super::flow::{from_db, from_vault};
use super::node::ExchangeNode;
use super::venue::Venue;
use super::{ExchangeError, SpotBalance};
use crate::commands::VaultHandle;
use crate::db::{Database, ExchangeAsset, ExchangeBalances, ExchangeWallet, Exchanges};
use crate::signer::exchange::{ExchangeId, has_transfers};
use crate::vault::{VaultError, VaultEvent, VaultState};

/// What one refresh of exchange balances did: assets stored, the exchanges asked (in the order of `ExchangeId::ALL`),
/// those of them where some account did not answer and, among those, the ones where an account's key was refused
/// (`ExchangeAuth`, S06: the data sources tab reads «Signature rejected»), then the own exchanges asked (E09b).
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ExchangeReport {
    pub written: u32,
    pub read: Vec<ExchangeId>,
    pub failed: Vec<ExchangeId>,
    pub refused: Vec<ExchangeId>,
    pub adapters: Vec<AdapterReport>,
}

/// An own exchange a refresh asked (E09b): `adapter:<key>`, its name and whether every account answered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdapterReport {
    pub exchange: String,
    pub name: String,
    pub whole: bool,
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

pub(super) fn assets_of(balances: &[SpotBalance]) -> Option<Vec<ExchangeAsset>> {
    balances
        .iter()
        .map(|b| ExchangeAsset::parse(&b.asset, &b.free, &b.locked))
        .collect()
}

type Read = (Vec<ExchangeAsset>, Option<Vec<ExchangeAsset>>);

/// Why an account was not read: the exchange refused its key, or anything else.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Unread {
    KeyRefused,
    Other,
}

fn wallet_of(
    answer: Result<Vec<SpotBalance>, ExchangeError>,
) -> Result<Vec<ExchangeAsset>, Unread> {
    match answer {
        Ok(balances) => assets_of(&balances).ok_or(Unread::Other),
        Err(ExchangeError::InvalidKey) => Err(Unread::KeyRefused),
        Err(_) => Err(Unread::Other),
    }
}

/// The trading account and, on OKX and KuCoin, the funding account (E10, ADR 0068), one after the other; none when
/// either does not answer whole.
fn read_account(
    node: &(dyn ExchangeNode + Sync),
    exchange: ExchangeId,
    account: &str,
) -> Result<Read, Unread> {
    let trading = wallet_of(node.balances(exchange, account))?;
    if !has_transfers(exchange) {
        return Ok((trading, None));
    }
    let funding = wallet_of(node.funding(exchange, account))?;
    Ok((trading, Some(funding)))
}

/// What the accounts of one exchange answered.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct ExchangeRead {
    written: u32,
    /// Every account answered.
    whole: bool,
    /// Some account's key was refused.
    refused: bool,
}

/// Reads the accounts of one exchange in turn.
fn read_exchange(
    database: &Database,
    node: &(dyn ExchangeNode + Sync),
    exchange: ExchangeId,
    accounts: &[String],
    now: &str,
) -> Result<ExchangeRead, ExchangeError> {
    let store = ExchangeBalances::new(database.clone());
    let mut read = ExchangeRead {
        written: 0,
        whole: true,
        refused: false,
    };
    for account in accounts {
        match read_account(node, exchange, account) {
            Ok((trading, funding)) => {
                let mut reads = vec![(ExchangeWallet::Trading, &trading[..])];
                if let Some(funding) = &funding {
                    reads.push((ExchangeWallet::Funding, &funding[..]));
                }
                let stored = store
                    .replace_wallets(account, &reads, now)
                    .map_err(from_db)?;
                read.written += u32::try_from(stored).unwrap_or(u32::MAX);
            }
            Err(unread) => {
                store.mark_failed(account, now).map_err(from_db)?;
                read.whole = false;
                read.refused |= unread == Unread::KeyRefused;
            }
        }
    }
    Ok(read)
}

type Asked<T> = Vec<(T, Vec<String>)>;

fn ids(database: &Database, exchange: &str) -> Result<Vec<String>, ExchangeError> {
    let accounts = Exchanges::new(database.clone())
        .accounts_of(exchange)
        .map_err(from_db)?;
    Ok(accounts.into_iter().map(|a| a.id).collect())
}

/// The exchanges to read with their accounts: the built-in ones, then the own ones (E09b).
fn to_ask(
    database: &Database,
    only: Option<&Venue>,
) -> Result<(Asked<ExchangeId>, Asked<Venue>), ExchangeError> {
    let mut builtin = Vec::new();
    for exchange in ExchangeId::ALL {
        if only.is_none_or(|o| *o == Venue::Builtin(exchange)) {
            let accounts = ids(database, exchange.as_str())?;
            if !accounts.is_empty() {
                builtin.push((exchange, accounts));
            }
        }
    }
    let mut own = Vec::new();
    let names = Exchanges::new(database.clone())
        .adapter_exchanges()
        .map_err(from_db)?;
    for venue in names.iter().filter_map(|name| Venue::parse(name)) {
        if only.is_none_or(|o| *o == venue) {
            let accounts = ids(database, venue.as_str())?;
            own.push((venue, accounts));
        }
    }
    Ok((builtin, own))
}

type Outcome = Result<(u32, bool), ExchangeError>;

/// Adds what the own exchanges answered to the report, named by their adapters.
fn add_own(
    database: &Database,
    report: &mut ExchangeReport,
    own: &Asked<Venue>,
    results: Vec<(Outcome, Vec<VaultEvent>)>,
    events: &mut Vec<VaultEvent>,
) -> Result<(), ExchangeError> {
    let adapters = installed_adapters(database).map_err(from_db)?;
    for ((venue, _), (result, more)) in own.iter().zip(results) {
        events.extend(more);
        let (written, whole) = result?;
        report.written += written;
        report.adapters.push(AdapterReport {
            exchange: venue.as_str().to_owned(),
            name: adapter_name(&adapters, venue.as_str()),
            whole,
        });
    }
    Ok(())
}

/// Reads the spot balances of every account (of `only`, when named) and stores them.
pub fn refresh_exchanges_with(
    vault: &VaultHandle,
    node: &(dyn ExchangeNode + Sync),
    only: Option<Venue>,
    now: &str,
) -> (Result<ExchangeReport, ExchangeError>, Vec<VaultEvent>) {
    let (database, mut events) = open_database(vault);
    let report = database.and_then(|database| {
        let (builtin, own) = to_ask(&database, only.as_ref())?;
        let (results, own_results) = thread::scope(|scope| {
            let database = &database;
            let reads: Vec<_> = builtin
                .iter()
                .map(|(exchange, accounts)| {
                    scope.spawn(move || read_exchange(database, node, *exchange, accounts, now))
                })
                .collect();
            let own_reads: Vec<_> = own
                .iter()
                .map(|(venue, accounts)| {
                    let side = node.adapters();
                    scope.spawn(move || read_own(vault, database, side, venue, accounts, now))
                })
                .collect();
            let failed = || Err(ExchangeError::Refused);
            let results: Vec<Result<ExchangeRead, ExchangeError>> = reads
                .into_iter()
                .map(|read| read.join().unwrap_or_else(|_| failed()))
                .collect();
            let own_results: Vec<(Outcome, Vec<VaultEvent>)> = own_reads
                .into_iter()
                .map(|read| {
                    read.join()
                        .unwrap_or_else(|_| (Err(ExchangeError::Refused), Vec::new()))
                })
                .collect();
            (results, own_results)
        });
        let mut report = ExchangeReport::default();
        for ((exchange, _), result) in builtin.iter().zip(results) {
            let read = result?;
            report.written += read.written;
            report.read.push(*exchange);
            if !read.whole {
                report.failed.push(*exchange);
            }
            if read.refused {
                report.refused.push(*exchange);
            }
        }
        add_own(&database, &mut report, &own, own_results, &mut events)?;
        Ok(report)
    });
    (report, events)
}
