//! One deposit from a wallet to an exchange (EX-08; E06, ADR 0065): a transfer of W07 (`send_with`: a run of
//! one action whose only allowed recipient is the address) to the wallet's **own** deposit address on the
//! exchange in the network of the transfer (E05). The request names no address: the core reads it from the
//! wallet's own binding, the main account's first. A wallet without one is refused and never gets the address
//! of another wallet; an address that needs a memo cannot be paid by a plain transfer.

use serde::Deserialize;
use specta::Type;

use super::ExchangeTransferError as Error;
use super::scope::{Events, from_db, open};
use crate::commands::VaultHandle;
use crate::commands::transfer::{
    TransferError, TransferNode, TransferRequest, TransferSent, send_with,
};
use crate::db::{
    ActivityLog, Database, DepositAddresses, DepositRow, ExchangeAccountsView, ExchangeKind,
};
use crate::runs::RunBook;
use crate::signer::exchange::ExchangeId;

/// What to deposit: from a stored wallet, to an exchange (ccxt id), on a network of the core (`evm:1`), the
/// native coin or a listed token by its symbol, an amount as plain decimal text.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DepositRequest {
    pub wallet_id: String,
    pub exchange: String,
    pub network: String,
    pub asset: String,
    pub amount: String,
}

pub(super) fn from_transfer(error: TransferError) -> Error {
    match error {
        TransferError::Locked => Error::Locked,
        TransferError::UnknownWallet => Error::UnknownWallet,
        TransferError::Unsupported | TransferError::BadAddress => Error::Unsupported,
        TransferError::BadAmount => Error::BadAmount,
        TransferError::NoPrice => Error::NoPrice,
        TransferError::Refused => Error::Refused,
        TransferError::NetworkUnavailable => Error::Unreachable,
        TransferError::SidecarUnavailable => Error::SidecarUnavailable,
        TransferError::Storage => Error::Storage,
    }
}

/// The wallet's own binding with an address on the exchange in `network`: the one on the main account first. Only
/// the wallet's own rows count; the address of another wallet, or of the account, is never its own (E05). Shared
/// with the plugins' `ctx.exchange.depositAddress` (PL07).
pub fn own_deposit(
    database: &Database,
    exchange: ExchangeId,
    wallet_id: &str,
    network: &str,
) -> Result<Option<DepositRow>, crate::db::DbError> {
    let accounts = ExchangeAccountsView::new(database.clone()).read(exchange.as_str())?;
    let main = accounts
        .iter()
        .find(|account| account.kind == ExchangeKind::Main)
        .map(|account| account.id.clone());
    let rows = DepositAddresses::new(database.clone()).list(exchange.as_str())?;
    let mut own: Vec<_> = rows
        .into_iter()
        .filter(|row| row.wallet_id == wallet_id && row.network == network)
        .filter(|row| row.address.is_some())
        .collect();
    own.sort_by_key(|row| Some(&row.account_id) != main.as_ref());
    Ok(own.into_iter().next())
}

/// The wallet's own deposit address on the exchange in `network`: the one on the main account first.
fn own_address(database: &Database, request: &DepositRequest) -> Result<String, Error> {
    let exchange = ExchangeId::parse(&request.exchange).ok_or(Error::UnknownExchange)?;
    let row = own_deposit(database, exchange, &request.wallet_id, &request.network)
        .map_err(from_db)?
        .ok_or(Error::NoAddress)?;
    if row.memo.is_some() {
        return Err(Error::Unsupported);
    }
    row.address.ok_or(Error::NoAddress)
}

pub fn deposit_with(
    vault: &VaultHandle,
    book: &RunBook,
    node: &dyn TransferNode,
    request: &DepositRequest,
    now: &dyn Fn() -> u64,
) -> (Result<TransferSent, Error>, Events) {
    let mut events = Vec::new();
    let prepared = open(vault, &mut events).and_then(|database| {
        let address = own_address(&database, request)?;
        Ok((database, address))
    });
    let (database, address) = match prepared {
        Ok(found) => found,
        Err(error) => return (Err(error), events),
    };
    let transfer = TransferRequest {
        wallet_id: request.wallet_id.clone(),
        network: request.network.clone(),
        asset: request.asset.clone(),
        to: address,
        amount: request.amount.clone(),
    };
    let (sent, more) = send_with(vault, book, node, &transfer, now);
    events.extend(more);
    let details = format!(
        "exchange={}; network={}; asset={}; result={}",
        request.exchange,
        request.network,
        request.asset,
        if sent.is_ok() { "sent" } else { "failed" }
    );
    // The transfer happened or not regardless of the log; a failed log line does not change the answer.
    ActivityLog::new(database)
        .append("exchanges", "deposit", &details)
        .ok();
    (sent.map_err(from_transfer), events)
}
