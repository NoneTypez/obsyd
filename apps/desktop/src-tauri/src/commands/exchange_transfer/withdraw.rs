//! One withdrawal from an exchange account to a wallet (EX-09; E06, ADR 0065). The request names the wallet by
//! its id, never an address: the core reads the address from the wallet's row, permits a run of exactly this
//! withdrawal (`RunBook::approve_withdrawals`), has the sidecar ask the exchange (the core signs it inside the
//! run) and ends the run with the exchange's answer. A key the stored rights say cannot withdraw, an exchange
//! without withdrawals and a wallet of another network are refused before anything is sent.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::ExchangeTransferError as Error;
use super::node::{WithdrawCall, WithdrawNode};
use super::scope::{Events, Network, from_db, networks, open};
use crate::commands::VaultHandle;
use crate::commands::exchanges::rights_of;
use crate::commands::spot::math::{Amount, cmp, zero};
use crate::db::{
    ActivityLog, Database, DbError, ExchangeAccountsView, ExchangeBalances, Exchanges, Wallet,
    Wallets, new_id,
};
use crate::runs::{Key, Level, Line, Payout, PermittedWithdrawal, RunBook, Var, WithdrawEnd, Word};
use crate::signer::exchange::{Decimal, ExchangeId, has_withdrawals, takes_client_id};

/// What to withdraw: from an exchange account, to a stored wallet, an asset in a network of the core
/// (`evm:42161`), an amount as plain decimal text.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WithdrawRequest {
    pub account_id: String,
    pub wallet_id: String,
    pub asset: String,
    pub network: String,
    pub amount: String,
}

/// The exchange took the request: its id of it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WithdrawRequested {
    pub id: String,
}

/// A withdrawal checked against what the core knows; nothing was asked of the exchange yet.
struct Prepared {
    exchange: ExchangeId,
    network: Network,
    wallet: Wallet,
    amount: Decimal,
}

fn exchange_of(database: &Database, account: &str) -> Result<ExchangeId, Error> {
    let (exchange, _) = Exchanges::new(database.clone())
        .signing_account(account)
        .map_err(from_db)?
        .ok_or(Error::UnknownAccount)?;
    ExchangeId::parse(&exchange).ok_or(Error::Unsupported)
}

/// Whether the stored rights of the account's key say it may not withdraw.
fn refused_by_rights(
    database: &Database,
    exchange: ExchangeId,
    account: &str,
) -> Result<bool, Error> {
    let accounts = ExchangeAccountsView::new(database.clone())
        .read(exchange.as_str())
        .map_err(from_db)?;
    let stored = accounts
        .iter()
        .find(|view| view.id == account)
        .ok_or(Error::UnknownAccount)?;
    Ok(rights_of(&stored.permissions).withdraw == Some(false))
}

fn free_of(database: &Database, account: &str, asset: &str) -> Result<Amount, Error> {
    let holdings = ExchangeBalances::new(database.clone())
        .of_account(account)
        .map_err(from_db)?;
    Ok(holdings
        .holdings
        .into_iter()
        .find(|holding| holding.asset == asset)
        .map_or_else(zero, |holding| holding.free))
}

fn prepare(database: &Database, request: &WithdrawRequest) -> Result<Prepared, Error> {
    let exchange = exchange_of(database, &request.account_id)?;
    if !has_withdrawals(exchange) {
        return Err(Error::Unsupported);
    }
    if refused_by_rights(database, exchange, &request.account_id)? {
        return Err(Error::NoWithdrawRight);
    }
    let wallet = match Wallets::new(database.clone()).get(&request.wallet_id) {
        Err(DbError::NotFound) => return Err(Error::UnknownWallet),
        other => other.map_err(from_db)?,
    };
    let network = networks()
        .into_iter()
        .find(|network| network.key == request.network && network.family == wallet.chain_key)
        .ok_or(Error::Unsupported)?;
    if network.decimals_of(&request.asset).is_none() {
        return Err(Error::UnknownToken);
    }
    let amount = Decimal::parse(request.amount.trim()).ok_or(Error::BadAmount)?;
    let (raw, scale) = amount.raw();
    let wanted = (raw.to_owned(), scale);
    if cmp(
        &wanted,
        &free_of(database, &request.account_id, &request.asset)?,
    )
    .is_gt()
    {
        return Err(Error::NotEnough);
    }
    Ok(Prepared {
        exchange,
        network,
        wallet,
        amount,
    })
}

/// The core's id of a request: letters and digits, as every exchange takes it.
pub(super) fn client_id() -> String {
    let id: String = new_id()
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .take(23)
        .collect();
    format!("w{id}")
}

fn line(request: &WithdrawRequest, outcome: &Result<String, Error>) -> Line {
    let word = |text: &'static str| Var::word(&Word::of(text));
    let line = Line::new(Level::Info, &Word::of("withdraw"), Key::Withdraw)
        .with("asset", Var::asset(&request.asset))
        .with("network", Var::network(&request.network));
    match outcome {
        Ok(_) => line.with("status", word("requested")),
        Err(error) => line
            .with("status", word("failed"))
            .with("reason", word(error.word())),
    }
}

fn withdraw_in_run(
    database: &Database,
    book: &RunBook,
    node: &dyn WithdrawNode,
    request: &WithdrawRequest,
    now: &dyn Fn() -> u64,
) -> Result<WithdrawRequested, Error> {
    let p = prepare(database, request)?;
    let id = client_id();
    let payout = Payout {
        account: request.account_id.clone(),
        exchange: p.exchange,
        coin: request.asset.clone(),
        network: p.network.key.clone(),
        amount: p.amount.clone(),
        client_id: takes_client_id(p.exchange).then(|| id.clone()),
    };
    let permitted = PermittedWithdrawal::to_wallet(&p.wallet, payout).ok_or(Error::Unsupported)?;
    let run = book
        .approve_withdrawals(database, vec![permitted], now())
        .map_err(|_| Error::Storage)?;
    let outcome = node.withdraw(&WithdrawCall {
        exchange: p.exchange,
        account: request.account_id.clone(),
        run: run.clone(),
        coin: request.asset.clone(),
        network: p.network.code,
        address: p.wallet.address.clone(),
        amount: p.amount.to_text(),
        client_id: id,
    });
    let line = line(request, &outcome);
    book.withdrawal_result(database, &run, &line, now());
    let end = if outcome.is_ok() {
        WithdrawEnd::Done
    } else {
        WithdrawEnd::Failed
    };
    book.finish_withdrawals(database, &run, end, now());
    let action = if outcome.is_ok() {
        "withdraw"
    } else {
        "withdraw_failed"
    };
    let message = line.message();
    let details = format!(
        "exchange={}; {}",
        p.exchange.as_str(),
        message.trim_start_matches("withdraw; ")
    );
    // The exchange took the request or not regardless of the log; a failed log line does not change the answer.
    ActivityLog::new(database.clone())
        .append("exchanges", action, &details)
        .ok();
    outcome.map(|id| WithdrawRequested { id })
}

pub fn withdraw_with(
    vault: &VaultHandle,
    book: &RunBook,
    node: &dyn WithdrawNode,
    request: &WithdrawRequest,
    now: &dyn Fn() -> u64,
) -> (Result<WithdrawRequested, Error>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events)
        .and_then(|database| withdraw_in_run(&database, book, node, request, now));
    (result, events)
}
