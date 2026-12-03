//! The monitor: asks every source in one round, keeps the state and wakes on a check (X02, ADR 0037). A balance
//! refresh tells it what it could read (D02, ADR 0048): a network it could not read stays down until a refresh
//! reads it again, and the price source is a group of its own. Exchanges join with the answer of their last balance
//! read (E04, Q72 A); the monitor never asks an exchange.

use std::collections::{HashMap, HashSet};
use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use super::{Connection, NetStatus, Source, SourceKind, SourceStatus};
use crate::commands::btc_data::BitcoinNode;
use crate::commands::cosmos_data::{CosmosNode, MAINNET_CHAIN_ID};
use crate::commands::prices::PRICE_SOURCE;
use crate::commands::sol_data::{MAINNET_GENESIS, SolanaNode};
use crate::commands::sui_data::{MAINNET_CHAIN, SuiNode};
use crate::commands::ton_data::{MAINNET_GLOBAL_ID, TonNode};
use crate::commands::{EvmNode, ExchangeReport, RefreshReport, exchange_name};

/// A node that can ask a source of any kind (the sidecar does all), from several threads at once.
pub trait SourceNode:
    EvmNode + BitcoinNode + SolanaNode + TonNode + CosmosNode + SuiNode + Sync
{
}

impl<T: EvmNode + BitcoinNode + SolanaNode + TonNode + CosmosNode + SuiNode + Sync> SourceNode
    for T
{
}

/// An EVM source answers when it reports the chain id it must; an Esplora when it gives the newest block (N03); a
/// Solana node when it reports the genesis of mainnet (N04); a toncenter API when it reports the global id of
/// mainnet (N05); a Cosmos SDK REST node when it reports the chain id of the Hub (N06); a Sui GraphQL service when it
/// reports the chain identifier of mainnet (N07).
pub fn source_answers(node: &dyn SourceNode, source: &Source) -> bool {
    match source.kind {
        SourceKind::Evm => node.chain_id(&source.rpc_url) == Ok(source.chain_id),
        SourceKind::Bitcoin => node.tip(&source.rpc_url).is_ok(),
        SourceKind::Solana => node
            .genesis(&source.rpc_url)
            .is_ok_and(|hash| hash == MAINNET_GENESIS),
        SourceKind::Ton => node.network(&source.rpc_url) == Ok(MAINNET_GLOBAL_ID),
        SourceKind::Cosmos => node
            .cosmos_network(&source.rpc_url)
            .is_ok_and(|id| id == MAINNET_CHAIN_ID),
        SourceKind::Sui => node
            .sui_network(&source.rpc_url)
            .is_ok_and(|chain| chain == MAINNET_CHAIN),
    }
}

/// A source by what it is asked: its chain id and its RPC.
type Key = (u64, String);

fn key(source: &Source) -> Key {
    (source.chain_id, source.rpc_url.clone())
}

#[derive(Debug, Default)]
struct Inner {
    status: NetStatus,
    /// The last answer of each source: a source that falls silent keeps its time.
    last_ok: HashMap<Key, String>,
    /// The sources the last balance refresh could not read.
    stale: HashSet<Key>,
    /// The price source after the last refresh that asked it.
    rates: Option<SourceStatus>,
    /// The exchanges after their last balance read, in the order of `ExchangeId::ALL`.
    exchanges: Vec<SourceStatus>,
    /// How long each network took to answer in the last round (S02), by its name.
    replies: HashMap<String, u32>,
    /// The exchanges whose last read was refused for its key (S06), by name.
    refused: HashSet<String>,
    woken: bool,
    stopped: bool,
}

impl Inner {
    fn source_status(&mut self, source: &Source, up: bool, now: &str) -> SourceStatus {
        let key = key(source);
        if up {
            self.last_ok.insert(key.clone(), now.to_owned());
        }
        // ISO UTC times of one format compare as text.
        let last_ok = self
            .last_ok
            .get(&key)
            .cloned()
            .max(source.last_data.clone());
        SourceStatus {
            name: source.name.clone(),
            up: up && !self.stale.contains(&key),
            last_ok,
        }
    }

    /// The new state from the networks of this moment; `None` when nothing changed.
    fn publish(&mut self, networks: Vec<SourceStatus>) -> Option<NetStatus> {
        let rates: Vec<SourceStatus> = self.rates.iter().cloned().collect();
        let exchanges = self.exchanges.clone();
        let all: Vec<&SourceStatus> = networks.iter().chain(&rates).chain(&exchanges).collect();
        let status = NetStatus {
            connection: connection_of(&all),
            last_ok: all.iter().filter_map(|s| s.last_ok.clone()).max(),
            networks,
            exchanges,
            rates,
        };
        if status == self.status {
            return None;
        }
        self.status = status.clone();
        Some(status)
    }
}

#[derive(Debug, Default)]
pub struct NetMonitor {
    inner: Mutex<Inner>,
    wake: Condvar,
}

/// Asks every source at once; the time of each answer, `None` for a source that did not answer.
fn ask_all(sources: &[Source], node: &dyn SourceNode) -> Vec<Option<u32>> {
    thread::scope(|scope| {
        let asks: Vec<_> = sources
            .iter()
            .map(|source| {
                scope.spawn(move || {
                    let started = Instant::now();
                    source_answers(node, source)
                        .then(|| u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX))
                })
            })
            .collect();
        asks.into_iter()
            .map(|ask| ask.join().unwrap_or(None))
            .collect()
    })
}

fn connection_of(networks: &[&SourceStatus]) -> Connection {
    let answering = networks.iter().filter(|source| source.up).count();
    if answering == 0 {
        Connection::Off
    } else if answering == networks.len() {
        Connection::Ok
    } else {
        Connection::Partial
    }
}

impl NetMonitor {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn status(&self) -> NetStatus {
        self.lock().status.clone()
    }

    /// How long a network took to answer in the last round that reached it (S02).
    pub fn reply_ms(&self, name: &str) -> Option<u32> {
        self.lock().replies.get(name).copied()
    }

    /// Whether the last read of an exchange was refused for an account's key (S06).
    pub fn key_refused(&self, name: &str) -> bool {
        self.lock().refused.contains(name)
    }

    /// Asks the sources; returns the new state when it changed.
    pub fn run_round(
        &self,
        sources: &[Source],
        node: &dyn SourceNode,
        now: &str,
    ) -> Option<NetStatus> {
        let answers = ask_all(sources, node);
        let mut inner = self.lock();
        for (source, reply) in sources.iter().zip(&answers) {
            match reply {
                Some(ms) => inner.replies.insert(source.name.clone(), *ms),
                None => inner.replies.remove(&source.name),
            };
        }
        let networks = sources
            .iter()
            .zip(answers)
            .map(|(source, reply)| inner.source_status(source, reply.is_some(), now))
            .collect();
        inner.publish(networks)
    }

    /// What a balance refresh at `sources` could read (D02): the networks named in `failed` stay down until a
    /// refresh reads them; the price source joins once a refresh asked it (any balance written).
    pub fn record_refresh(
        &self,
        sources: &[Source],
        report: &RefreshReport,
        now: &str,
    ) -> Option<NetStatus> {
        let failed: HashSet<&str> = report.failed.iter().map(String::as_str).collect();
        let mut inner = self.lock();
        inner.stale = sources
            .iter()
            .filter(|source| failed.contains(source.name.as_str()))
            .map(key)
            .collect();
        let networks = sources
            .iter()
            .map(|source| inner.source_status(source, !failed.contains(source.name.as_str()), now))
            .collect();
        let rates_down = failed.contains(PRICE_SOURCE);
        if report.written > 0 || rates_down {
            let before = inner.rates.take().and_then(|rates| rates.last_ok);
            inner.rates = Some(SourceStatus {
                name: PRICE_SOURCE.to_owned(),
                up: !rates_down,
                last_ok: if rates_down {
                    before
                } else {
                    Some(now.to_owned())
                },
            });
        }
        inner.publish(networks)
    }

    /// What a read of exchange balances could read (E04, Q72 A): each exchange read is up when every account answered,
    /// and keeps the time of its last whole answer. A `whole` read (every exchange) drops the exchanges it did not
    /// ask (disconnected); a read of one exchange keeps the others.
    pub fn record_exchanges(
        &self,
        report: &ExchangeReport,
        whole: bool,
        now: &str,
    ) -> Option<NetStatus> {
        let mut inner = self.lock();
        let before = std::mem::take(&mut inner.exchanges);
        let last = |name: &str| {
            before
                .iter()
                .find(|s| s.name == name)
                .and_then(|s| s.last_ok.clone())
        };
        let mut exchanges: Vec<SourceStatus> = Vec::new();
        for exchange in crate::signer::exchange::ExchangeId::ALL {
            let name = exchange_name(exchange);
            if report.read.contains(&exchange) {
                let up = !report.failed.contains(&exchange);
                if report.refused.contains(&exchange) {
                    inner.refused.insert(name.to_owned());
                } else {
                    inner.refused.remove(name);
                }
                exchanges.push(SourceStatus {
                    name: name.to_owned(),
                    up,
                    last_ok: if up { Some(now.to_owned()) } else { last(name) },
                });
            } else if let Some(kept) = before.iter().find(|s| s.name == name && !whole) {
                exchanges.push(kept.clone());
            }
        }
        exchanges.extend(own_statuses(&before, report, whole, now));
        inner
            .refused
            .retain(|name| exchanges.iter().any(|s| &s.name == name));
        inner.exchanges = exchanges;
        let networks = inner.status.networks.clone();
        inner.publish(networks)
    }

    /// Asks for a round now («Retry», an unlock, a sidecar that has just started).
    pub fn check_now(&self) {
        self.lock().woken = true;
        self.wake.notify_all();
    }

    pub fn stop(&self) {
        self.lock().stopped = true;
        self.wake.notify_all();
    }

    /// Waits for the period or a check; `false` once stopped.
    pub fn wait(&self, period: Duration) -> bool {
        let inner = self.lock();
        let (mut inner, _) = self
            .wake
            .wait_timeout_while(inner, period, |inner| !inner.woken && !inner.stopped)
            .unwrap_or_else(PoisonError::into_inner);
        inner.woken = false;
        !inner.stopped
    }
}

/// The own exchanges (E09b) after the built-in ones, by the name of their adapter: those the read asked, then, after
/// a read of one exchange, the others as they were.
fn own_statuses(
    before: &[SourceStatus],
    report: &ExchangeReport,
    whole: bool,
    now: &str,
) -> Vec<SourceStatus> {
    let last = |name: &str| {
        before
            .iter()
            .find(|s| s.name == name)
            .and_then(|s| s.last_ok.clone())
    };
    let mut own: Vec<SourceStatus> = report
        .adapters
        .iter()
        .map(|read| SourceStatus {
            name: read.name.clone(),
            up: read.whole,
            last_ok: if read.whole {
                Some(now.to_owned())
            } else {
                last(&read.name)
            },
        })
        .collect();
    if !whole {
        let builtin: Vec<&str> = crate::signer::exchange::ExchangeId::ALL
            .into_iter()
            .map(exchange_name)
            .collect();
        let kept: Vec<SourceStatus> = before
            .iter()
            .filter(|s| !builtin.contains(&s.name.as_str()))
            .filter(|s| own.iter().all(|asked| asked.name != s.name))
            .cloned()
            .collect();
        own.extend(kept);
    }
    own
}
