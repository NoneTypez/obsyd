//! What the exchange submenus of a wallet row menu show (W09, ADR 0066): for a deposit and for a withdrawal,
//! every exchange of the core with whether the chosen wallets can use it and, if not, why. Read from the stored
//! data only; nothing is asked of an exchange and no address leaves the core.
//!
//! A deposit goes to a wallet's own deposit address, so it counts the chosen wallets that have none on the
//! exchange: a wallet bound without an address has none, and an address of another wallet is never its own.
//! A withdrawal goes to the wallet's own address in its network, so no deposit address is counted for it.

use std::collections::HashSet;

use super::scope::{Events, from_db, open};
use super::{ExchangeTransferError as Error, TargetState, TransferTarget, TransferTargets};
use crate::commands::VaultHandle;
use crate::commands::exchanges::exchange_name;
use crate::db::{Database, DepositAddresses, ExchangeOverview, ExchangeSummary, Wallets};
use crate::signer::exchange::{ExchangeId, has_withdrawals};

/// The chosen wallets, each once; an id the database does not have is refused.
fn chosen(database: &Database, wallet_ids: &[String]) -> Result<HashSet<String>, Error> {
    let known: HashSet<String> = Wallets::new(database.clone())
        .list()
        .map_err(from_db)?
        .into_iter()
        .map(|wallet| wallet.id)
        .collect();
    let ids: HashSet<String> = wallet_ids.iter().cloned().collect();
    if ids.iter().all(|id| known.contains(id)) {
        Ok(ids)
    } else {
        Err(Error::UnknownWallet)
    }
}

/// How many of the chosen wallets have no deposit address of their own on the exchange.
fn without_address(
    database: &Database,
    exchange: ExchangeId,
    wallets: &HashSet<String>,
) -> Result<usize, Error> {
    let own: HashSet<String> = DepositAddresses::new(database.clone())
        .list(exchange.as_str())
        .map_err(from_db)?
        .into_iter()
        .filter(|row| row.address.is_some())
        .map(|row| row.wallet_id)
        .collect();
    Ok(wallets.iter().filter(|id| !own.contains(*id)).count())
}

fn row(exchange: ExchangeId, state: TargetState, missing: usize) -> TransferTarget {
    TransferTarget {
        id: exchange.as_str().to_owned(),
        name: exchange_name(exchange).to_owned(),
        state,
        missing: u32::try_from(missing).unwrap_or(u32::MAX),
    }
}

fn deposit_row(
    database: &Database,
    exchange: ExchangeId,
    connected: Option<&ExchangeSummary>,
    wallets: &HashSet<String>,
) -> Result<TransferTarget, Error> {
    if connected.is_none() {
        return Ok(row(exchange, TargetState::NotConnected, 0));
    }
    let missing = without_address(database, exchange, wallets)?;
    let none = !wallets.is_empty() && missing == wallets.len();
    let state = if none {
        TargetState::NoAddress
    } else {
        TargetState::Ok
    };
    Ok(row(exchange, state, missing))
}

fn withdraw_row(exchange: ExchangeId, connected: Option<&ExchangeSummary>) -> TransferTarget {
    let state = match connected {
        None => TargetState::NotConnected,
        Some(_) if !has_withdrawals(exchange) => TargetState::Unsupported,
        Some(summary) if summary.down => TargetState::NotResponding,
        Some(_) => TargetState::Ok,
    };
    row(exchange, state, 0)
}

fn targets_of(database: &Database, wallet_ids: &[String]) -> Result<TransferTargets, Error> {
    let wallets = chosen(database, wallet_ids)?;
    let connected = ExchangeOverview::new(database.clone())
        .read()
        .map_err(from_db)?
        .exchanges;
    let of = |exchange: ExchangeId| {
        connected
            .iter()
            .find(|summary| summary.exchange == exchange.as_str())
    };
    let deposit = ExchangeId::ALL
        .into_iter()
        .map(|exchange| deposit_row(database, exchange, of(exchange), &wallets))
        .collect::<Result<_, _>>()?;
    let withdraw = ExchangeId::ALL
        .into_iter()
        .map(|exchange| withdraw_row(exchange, of(exchange)))
        .collect();
    Ok(TransferTargets { deposit, withdraw })
}

pub fn targets_with(
    vault: &VaultHandle,
    wallet_ids: &[String],
) -> (Result<TransferTargets, Error>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events).and_then(|database| targets_of(&database, wallet_ids));
    (result, events)
}
