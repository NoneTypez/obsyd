//! The flows behind the transfer commands (W07, ADR 0052). The vault lock is held only to read the database handle
//! and to allow the run; the sidecar is asked outside it, so its `sign_request` reaches the vault meanwhile.

use super::node::{FeeEstimate, RunRef, SendError, TransferNode};
use super::resolve::{NATIVE_DECIMALS, Resolved, resolve};
use super::watch::{Looked, Watch, look};
use super::{TransferError, TransferQuote, TransferRequest, TransferSent};
use crate::commands::VaultHandle;
use crate::commands::runs::CachedPricing;
use crate::commands::wallets::{TokenAmount, UsdAmount};
use crate::db::decimal::{self, DecimalSum};
use crate::db::{ActivityLog, AllowKind, Allowed, Database};
use crate::limits::LimitInput;
use crate::runs::{Permit, Pricing, RunBook, RunError, RunOutcome, Word};
use crate::vault::{VaultError, VaultEvent, VaultState};

type Events = Vec<VaultEvent>;

/// The database of an unlocked vault.
fn database(vault: &VaultHandle, events: &mut Events) -> Result<Database, TransferError> {
    let (result, more) = vault.call(|v| match v.status()? {
        VaultState::Unlocked => Ok(v.store_mut().database()),
        _ => Err(VaultError::Locked),
    });
    events.extend(more);
    result.map_err(|_| TransferError::Locked)
}

fn from_send(error: SendError) -> TransferError {
    match error {
        SendError::Network => TransferError::NetworkUnavailable,
        SendError::NoSidecar => TransferError::SidecarUnavailable,
        SendError::Refused => TransferError::Refused,
        SendError::NoPrice => TransferError::NoPrice,
        SendError::Locked => TransferError::Locked,
    }
}

pub fn quote_with(
    vault: &VaultHandle,
    node: &dyn TransferNode,
    request: &TransferRequest,
    now_ms: u64,
) -> (Result<TransferQuote, TransferError>, Events) {
    let mut events = Vec::new();
    let result = database(vault, &mut events).and_then(|database| {
        let resolved = resolve(&database, request)?;
        let estimate = node.quote(&resolved.call).map_err(from_send)?;
        priced(&database, &resolved, &estimate, now_ms)
    });
    (result, events)
}

/// The worst-case fee valued at the cached price of the native coin; the total of a native transfer.
fn priced(
    database: &Database,
    resolved: &Resolved,
    estimate: &FeeEstimate,
    now_ms: u64,
) -> Result<TransferQuote, TransferError> {
    let (fee_wei, _) = decimal::multiply(&estimate.gas, 0, &estimate.max_fee_per_gas, 0)
        .ok_or(TransferError::NetworkUnavailable)?;
    let price = CachedPricing::new(database.clone(), now_ms)
        .native_usd(&resolved.network)
        .ok_or(TransferError::NoPrice)?;
    let (price_raw, price_decimals) = price.raw();
    let (usd_raw, usd_decimals) =
        decimal::multiply(&fee_wei, NATIVE_DECIMALS, price_raw, price_decimals)
            .ok_or(TransferError::NoPrice)?;
    let total = match resolved.call.contract {
        Some(_) => None,
        None => {
            let mut sum = DecimalSum::default();
            sum.add(&resolved.call.amount, NATIVE_DECIMALS);
            sum.add(&fee_wei, NATIVE_DECIMALS);
            sum.raw()
                .map(|(raw, decimals)| TokenAmount { raw, decimals })
        }
    };
    Ok(TransferQuote {
        fee: TokenAmount {
            raw: fee_wei,
            decimals: NATIVE_DECIMALS,
        },
        fee_usd: UsdAmount {
            raw: usd_raw,
            decimals: usd_decimals,
        },
        symbol: resolved.symbol.clone(),
        total,
    })
}

/// One action, one hour, the default spend limit; the recipient and the token contract are the only addresses.
fn permit(request: &TransferRequest, resolved: &Resolved) -> Permit {
    let allowed = |kind, address: &str| Allowed {
        kind,
        chain_key: resolved.network.clone(),
        address: address.to_owned(),
    };
    let mut allow = vec![allowed(AllowKind::Recipient, &resolved.call.recipient)];
    if let Some(contract) = &resolved.call.contract {
        allow.push(allowed(AllowKind::Contract, contract));
    }
    Permit {
        plugin: None,
        project_id: None,
        limits: LimitInput {
            max_actions: Some(1),
            hours: Some(1),
            ..LimitInput::defaults()
        },
        wallet_ids: vec![request.wallet_id.clone()],
        allow,
    }
}

fn from_run(error: RunError) -> TransferError {
    match error {
        RunError::Locked => TransferError::Locked,
        RunError::UnknownWallet => TransferError::UnknownWallet,
        RunError::UnsupportedWallet => TransferError::Unsupported,
        RunError::BadAddress => TransferError::BadAddress,
        _ => TransferError::Storage,
    }
}

fn reason(error: SendError) -> &'static str {
    match error {
        SendError::Network => "network",
        SendError::NoSidecar => "sidecar",
        SendError::Refused => "refused",
        SendError::NoPrice => "price",
        SendError::Locked => "locked",
    }
}

pub fn send_with(
    vault: &VaultHandle,
    book: &RunBook,
    node: &dyn TransferNode,
    request: &TransferRequest,
    now: &dyn Fn() -> u64,
) -> (Result<TransferSent, TransferError>, Events) {
    send_watched(vault, book, node, request, now, &|_| {})
}

/// `send_with`, handing `after` what is left to watch (W07b): the receipt of an answered transfer, or a silent one
/// the network may still take. The command watches it on a thread of its own.
pub fn send_watched(
    vault: &VaultHandle,
    book: &RunBook,
    node: &dyn TransferNode,
    request: &TransferRequest,
    now: &dyn Fn() -> u64,
    after: &dyn Fn(Watch),
) -> (Result<TransferSent, TransferError>, Events) {
    let mut events = Vec::new();
    let result = send_in_run(vault, book, (node, after), request, now, &mut events);
    (result, events)
}

fn send_in_run(
    vault: &VaultHandle,
    book: &RunBook,
    (node, after): (&dyn TransferNode, &dyn Fn(Watch)),
    request: &TransferRequest,
    now: &dyn Fn() -> u64,
    events: &mut Events,
) -> Result<TransferSent, TransferError> {
    let database = database(vault, events)?;
    let resolved = resolve(&database, request)?;
    let permit = permit(request, &resolved);
    let (approved, more) = vault.call(|v| Ok(book.approve(v, &database, &permit, now())));
    events.extend(more);
    let run_id = approved
        .map_err(|_| TransferError::Storage)?
        .map_err(from_run)?;
    let run = RunRef {
        run_id: run_id.clone(),
        wallet_id: request.wallet_id.clone(),
        network: resolved.network.clone(),
    };
    // The one target of the run starts its one step (RN01b); `finish` ends it.
    if let Some(item) = book.item_of_wallet(&run_id, &request.wallet_id) {
        book.start_item(&database, (&run_id, &item), &Word::of("transfer"), now())
            .ok();
    }
    let sent = node.send(&resolved.call, &run);
    let (result, word) = settle_send(book, &database, (node, after), (&run, &resolved), sent, now);
    let details = format!(
        "network={}; asset={}; result={word}",
        resolved.network, resolved.asset
    );
    // The transfer happened or not regardless of the log; a failed log line does not change the answer.
    ActivityLog::new(database)
        .append("wallets", "send", &details)
        .ok();
    result.map(|hash| TransferSent { hash }).map_err(from_send)
}

/// Ends the run by what `evm.send` answered. A transaction the core signed whose sending went silent may have gone:
/// it is looked up by the core's hash and written failed only once it can no longer go (W07b).
fn settle_send(
    book: &RunBook,
    database: &Database,
    (node, after): (&dyn TransferNode, &dyn Fn(Watch)),
    (run, resolved): (&RunRef, &Resolved),
    sent: Result<String, SendError>,
    now: &dyn Fn() -> u64,
) -> (Result<String, SendError>, &'static str) {
    let signed = book.signed_hash(&run.run_id, &run.wallet_id);
    let watch = |hash: &str, unsure| Watch {
        run_id: run.run_id.clone(),
        wallet_id: run.wallet_id.clone(),
        rpc_url: resolved.call.rpc_url.clone(),
        from: resolved.call.from.clone(),
        hash: hash.to_owned(),
        unsure,
    };
    let error = match (sent, signed) {
        (Ok(hash), _) => {
            book.finish(
                database,
                &run.run_id,
                RunOutcome::Sent { hash: hash.clone() },
                now(),
            );
            after(watch(&hash, false));
            return (Ok(hash), "sent");
        }
        (Err(error), None) => error,
        (Err(error), Some(hash)) => {
            let unsure = watch(&hash, true);
            match look(book, database, node, &unsure, now) {
                Looked::Mined => return (Ok(hash), "sent"),
                Looked::Dropped => return (Err(error), "failed"),
                Looked::Unknown => {
                    book.awaiting_receipt(database, &run.run_id);
                    after(unsure);
                    return (Err(error), "pending");
                }
            }
        }
    };
    let outcome = RunOutcome::Failed {
        reason: reason(error),
    };
    book.finish(database, &run.run_id, outcome, now());
    (Err(error), "failed")
}
