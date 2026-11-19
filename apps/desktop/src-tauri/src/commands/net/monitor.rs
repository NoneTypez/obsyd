//! The monitor: asks every source in one round, keeps the state and wakes on a check (X02, ADR 0037).

use std::collections::HashMap;
use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use super::{Connection, NetStatus, Source, SourceStatus};
use crate::commands::EvmNode;

#[derive(Debug, Default)]
struct Inner {
    status: NetStatus,
    /// The last answer of each source, by what it is asked: a source that falls silent keeps its time.
    last_ok: HashMap<(u64, String), String>,
    woken: bool,
    stopped: bool,
}

#[derive(Debug, Default)]
pub struct NetMonitor {
    inner: Mutex<Inner>,
    wake: Condvar,
}

/// Asks every source at once; a source answers when it reports the chain id it must.
fn ask_all(sources: &[Source], node: &(dyn EvmNode + Sync)) -> Vec<bool> {
    thread::scope(|scope| {
        let asks: Vec<_> = sources
            .iter()
            .map(|source| {
                scope.spawn(move || node.chain_id(&source.rpc_url) == Ok(source.chain_id))
            })
            .collect();
        asks.into_iter()
            .map(|ask| ask.join().unwrap_or(false))
            .collect()
    })
}

fn connection_of(networks: &[SourceStatus]) -> Connection {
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

    /// Asks the sources; returns the new state when it changed.
    pub fn run_round(
        &self,
        sources: &[Source],
        node: &(dyn EvmNode + Sync),
        now: &str,
    ) -> Option<NetStatus> {
        let answers = ask_all(sources, node);
        let mut inner = self.lock();
        let mut networks = Vec::with_capacity(sources.len());
        for (source, up) in sources.iter().zip(answers) {
            let key = (source.chain_id, source.rpc_url.clone());
            if up {
                inner.last_ok.insert(key.clone(), now.to_owned());
            }
            // ISO UTC times of one format compare as text.
            let last_ok = inner
                .last_ok
                .get(&key)
                .cloned()
                .max(source.last_data.clone());
            networks.push(SourceStatus {
                name: source.name.clone(),
                up,
                last_ok,
            });
        }
        let status = NetStatus {
            connection: connection_of(&networks),
            last_ok: networks.iter().filter_map(|s| s.last_ok.clone()).max(),
            networks,
            exchanges: Vec::new(),
        };
        if status == inner.status {
            return None;
        }
        inner.status = status.clone();
        Some(status)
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
