//! «Pull via API» (E05, ADR 0063). Each account of the exchange with wallets waiting for an address is asked, with
//! its own key, for its deposit address in their network (one read per account and network, the accounts one
//! after another, the sidecar outside the vault lock). An address goes to a waiting wallet only when it is the one
//! wallet waiting on that account and network and nobody else owns the address: a shared address is never used
//! (Product/05 rule 6). An account that does not answer keeps its wallets waiting; the others go on.

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use specta::Type;

use super::ExchangeError;
use super::balances::open_database;
use super::deposit_networks::deposit_network;
use super::flow::from_db;
use super::node::ExchangeNode;
use crate::commands::VaultHandle;
use crate::db::{
    ActivityLog, AddressSource, Binding, Database, DepositAddresses, NewAddress, Waiting,
};
use crate::signer::deposit::deposit_address;
use crate::signer::exchange::ExchangeId;
use crate::vault::VaultEvent;

/// One pull at a time.
#[derive(Debug, Default)]
pub struct PullGate(AtomicBool);

impl PullGate {
    pub fn try_enter(&self) -> bool {
        self.0
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
    }

    pub fn leave(&self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// What a pull did: accounts asked of those with waiting wallets, addresses written, wallets still waiting and
/// accounts that did not answer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PullReport {
    pub checked: u32,
    pub total: u32,
    pub found: u32,
    pub still_missing: u32,
    pub failed: u32,
}

/// The waiting bindings of one account, by network, in the order stored.
struct AccountWait {
    account: String,
    networks: Vec<(String, Vec<Waiting>)>,
}

fn by_account(waiting: Vec<Waiting>) -> Vec<AccountWait> {
    let mut accounts: Vec<AccountWait> = Vec::new();
    for wait in waiting {
        let at = match accounts.iter().position(|a| a.account == wait.account_id) {
            Some(at) => at,
            None => {
                accounts.push(AccountWait {
                    account: wait.account_id.clone(),
                    networks: Vec::new(),
                });
                accounts.len() - 1
            }
        };
        let networks = &mut accounts[at].networks;
        match networks
            .iter_mut()
            .find(|(network, _)| *network == wait.network)
        {
            Some((_, wallets)) => wallets.push(wait),
            None => networks.push((wait.network.clone(), vec![wait])),
        }
    }
    accounts
}

/// Stores the address for the one wallet waiting, if it is a valid address of the network nobody owns.
fn give(
    repo: &DepositAddresses,
    network: &str,
    wallets: &[Waiting],
    found: &str,
    memo: Option<String>,
) -> bool {
    let [only] = wallets else {
        return false;
    };
    let Ok(address) = deposit_address(network, found) else {
        return false;
    };
    if !matches!(repo.owner_of(network, &address), Ok(None)) {
        return false;
    }
    let binding = Binding {
        wallet_id: only.wallet_id.clone(),
        account_id: only.account_id.clone(),
        network: network.to_owned(),
    };
    repo.set(
        &binding,
        &NewAddress {
            address,
            memo,
            source: AddressSource::Api,
        },
    )
    .is_ok()
}

/// Asks one account for every network its wallets wait in; `None` when it did not answer.
fn pull_account(
    repo: &DepositAddresses,
    node: &dyn ExchangeNode,
    exchange: ExchangeId,
    wait: &AccountWait,
) -> Option<u32> {
    let mut found = 0;
    for (network, wallets) in &wait.networks {
        let Some(asked) = deposit_network(network) else {
            continue;
        };
        let answer = node
            .deposit_address(exchange, &wait.account, asked.coin, asked.code)
            .ok()?;
        if let Some(answer) = answer {
            found += u32::from(give(repo, network, wallets, &answer.address, answer.memo));
        }
    }
    Some(found)
}

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

fn pull_exchange(
    database: &Database,
    node: &dyn ExchangeNode,
    exchange: ExchangeId,
    progress: &mut dyn FnMut(u32, u32),
) -> Result<PullReport, ExchangeError> {
    let repo = DepositAddresses::new(database.clone());
    let waiting = repo.waiting(exchange.as_str()).map_err(from_db)?;
    let waiting_wallets = count(waiting.len());
    let accounts = by_account(waiting);
    let mut report = PullReport {
        total: count(accounts.len()),
        ..PullReport::default()
    };
    for wait in &accounts {
        report.checked += 1;
        match pull_account(&repo, node, exchange, wait) {
            Some(found) => report.found += found,
            None => report.failed += 1,
        }
        progress(report.checked, report.total);
    }
    report.still_missing = waiting_wallets - report.found;
    let details = format!(
        "exchange={}; accounts={}; found={}; missing={}; failed={}",
        exchange.as_str(),
        report.total,
        report.found,
        report.still_missing,
        report.failed
    );
    ActivityLog::new(database.clone())
        .append("exchanges", "address_pull", &details)
        .map_err(from_db)?;
    Ok(report)
}

/// Pulls the deposit addresses of `exchange`; `progress(done, total)` after each account.
pub fn pull_with(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    gate: &PullGate,
    exchange: &str,
    progress: &mut dyn FnMut(u32, u32),
) -> (Result<PullReport, ExchangeError>, Vec<VaultEvent>) {
    let Some(exchange) = ExchangeId::parse(exchange) else {
        return (Err(ExchangeError::Invalid), Vec::new());
    };
    if !gate.try_enter() {
        return (Err(ExchangeError::Busy), Vec::new());
    }
    let (database, events) = open_database(vault);
    let report = database.and_then(|database| pull_exchange(&database, node, exchange, progress));
    gate.leave();
    (report, events)
}
