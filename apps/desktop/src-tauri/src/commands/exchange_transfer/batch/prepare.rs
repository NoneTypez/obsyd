//! The operations of a batch (B01, ADR 0067), built from the rows of the transfer plan (`plan.rs`): every wallet the
//! plan calls ready becomes one operation; the others, and those that cannot pay the gas or are below the exchange's
//! minimum, are left out with the reason. A deposit pays the wallet's own deposit address (the main account's
//! first), never another one; the node is asked whether the transfer would go through. A withdrawal reads the
//! exchange's terms once, keeps the amount on the exchange's step and pays the wallet's own address. Every amount
//! and fee is valued in USD at the cached price; an asset without a fresh price cannot be batched.

use super::super::deposit::from_transfer;
use super::super::plan::{Planned, Row, planned};
use super::super::scope::{Scope, TokenOption, from_db, read};
use super::super::withdraw::client_id;
use super::super::{
    ExchangeTransferError as Error, TransferDirection, TransferPlanRequest, TransferScope,
};
use super::node::{BatchNode, Checked, Terms};
use super::{BatchOpError, BatchRequest, BatchSkip, BatchSkipReason};
use crate::commands::exchanges::exchange_name;
use crate::commands::runs::CachedPricing;
use crate::commands::spot::math::{Amount, cmp, plus, round_down, text, times};
use crate::commands::transfer::{TransferCall, TransferRequest, resolve};
use crate::db::{Database, DepositRow, ExchangeKind, Prices, Wallet, iso_utc};
use crate::limits::Usd;
use crate::runs::Pricing;
use crate::signer::exchange::ExchangeId;

/// The oldest price a batch still values an amount with (as a run values its fees).
const FRESH_FOR_MS: u64 = 24 * 3_600_000;
const WEI_DECIMALS: u32 = 18;

/// How one operation moves the money.
#[derive(Debug, Clone)]
pub(super) enum Route {
    /// A transfer of the wallet to its own deposit address (`row`).
    Deposit {
        call: TransferCall,
        network: String,
        row: Box<DepositRow>,
    },
    /// A withdrawal of the account to the wallet in `network`, with the core's id of the request.
    Withdraw {
        network: String,
        code: &'static str,
        client_id: String,
        /// The exchange's fee in the coin, paid from the account on top of the amount.
        fee: Amount,
    },
}

#[derive(Debug, Clone)]
pub(super) struct PlannedOp {
    pub wallet: Wallet,
    pub from: String,
    pub to: String,
    pub amount: Amount,
    pub usd: Usd,
    pub fee_usd: Usd,
    pub route: Route,
    /// Why it would fail, as far as the core can tell without sending it.
    pub problem: Option<BatchOpError>,
}

pub(super) struct Prepared {
    pub request: BatchRequest,
    pub exchange: ExchangeId,
    pub account_id: String,
    pub token: TokenOption,
    pub ops: Vec<PlannedOp>,
    pub skipped: Vec<BatchSkip>,
}

/// The cached USD price of one whole `asset`, at most a day old.
fn asset_usd(database: &Database, asset: &str, now_ms: u64) -> Result<Usd, Error> {
    let oldest = iso_utc(now_ms.saturating_sub(FRESH_FOR_MS));
    let price = Prices::new(database.clone())
        .all()
        .map_err(from_db)?
        .into_iter()
        .find(|price| price.asset == asset && price.fetched_at >= oldest)
        .ok_or(Error::NoPrice)?;
    Usd::from_raw(&price.usd_raw, price.usd_decimals).ok_or(Error::NoPrice)
}

fn usd_of(amount: &Amount, price: &Usd) -> Result<Usd, Error> {
    let (raw, decimals) = price.raw();
    let value = times(amount, &(raw.to_owned(), decimals));
    Usd::from_raw(&value.0, value.1).ok_or(Error::NoPrice)
}

/// The wallet's own deposit row in `network`: an address, no memo, the main account's first.
fn own_row(scope: &Scope, wallet: &Wallet, network: &str) -> Option<DepositRow> {
    let main = scope
        .accounts
        .iter()
        .find(|account| account.kind == ExchangeKind::Main)
        .map(|account| account.id.as_str());
    let mut own: Vec<&DepositRow> = scope
        .bindings
        .iter()
        .filter(|row| row.wallet_id == wallet.id && row.network == network)
        .filter(|row| row.address.is_some() && row.memo.is_none())
        .collect();
    own.sort_by_key(|row| Some(row.account_id.as_str()) != main);
    own.first().map(|row| (*row).clone())
}

/// What the plan says of a wallet that does not take part.
fn skip_of(row: &Row) -> Option<BatchSkipReason> {
    match row {
        Row::Ready(_) => None,
        Row::Short => Some(BatchSkipReason::LowBalance),
        Row::NoAddress => Some(BatchSkipReason::NoAddress),
        Row::OtherNetwork => Some(BatchSkipReason::OtherNetwork),
    }
}

/// What every operation of a batch shares.
struct Context<'a> {
    database: &'a Database,
    node: &'a dyn BatchNode,
    scope: &'a Scope,
    token: &'a TokenOption,
    price: Usd,
    now_ms: u64,
}

type Built = Result<PlannedOp, BatchSkipReason>;

/// The USD fee of a transfer the node checked, and why it would fail; `Err` when the wallet cannot pay the gas.
fn fee_of(
    cx: &Context<'_>,
    network: &str,
    call: &TransferCall,
    checked: Checked,
) -> Result<Result<(Usd, Option<BatchOpError>), BatchSkipReason>, Error> {
    let Checked::Fits {
        gas,
        max_fee_per_gas,
        balance,
    } = checked
    else {
        return Ok(Ok((Usd::zero(), Some(BatchOpError::Reverted))));
    };
    let fee = times(&(gas, 0), &(max_fee_per_gas, 0));
    let native = match call.contract {
        None => plus(&fee, &(call.amount.clone(), 0)),
        Some(_) => fee.clone(),
    };
    if cmp(&native, &(balance, 0)).is_gt() {
        return Ok(Err(BatchSkipReason::LowGas));
    }
    let native_price = CachedPricing::new(cx.database.clone(), cx.now_ms)
        .native_usd(network)
        .ok_or(Error::NoPrice)?;
    Ok(Ok((usd_of(&(fee.0, WEI_DECIMALS), &native_price)?, None)))
}

fn deposit_op(cx: &Context<'_>, wallet: &Wallet, amount: Amount) -> Result<Built, Error> {
    let network = cx.token.network.key.clone();
    let Some(row) = own_row(cx.scope, wallet, &network) else {
        return Ok(Err(BatchSkipReason::NoAddress));
    };
    let to = row.address.clone().ok_or(Error::NoAddress)?;
    let request = TransferRequest {
        wallet_id: wallet.id.clone(),
        network: network.clone(),
        asset: cx.token.asset.clone(),
        to: to.clone(),
        amount: text(&amount),
    };
    let resolved = resolve(cx.database, &request).map_err(from_transfer)?;
    let chain_id = network
        .strip_prefix("evm:")
        .and_then(|id| id.parse().ok())
        .ok_or(Error::Unsupported)?;
    let checked = cx.node.check(&resolved.call, chain_id)?;
    let (fee_usd, problem) = match fee_of(cx, &network, &resolved.call, checked)? {
        Ok(fee) => fee,
        Err(skip) => return Ok(Err(skip)),
    };
    Ok(Ok(PlannedOp {
        from: wallet.label.clone(),
        to,
        usd: usd_of(&amount, &cx.price)?,
        fee_usd,
        route: Route::Deposit {
            call: resolved.call,
            network,
            row: Box::new(row),
        },
        problem,
        wallet: wallet.clone(),
        amount,
    }))
}

fn withdraw_op(
    cx: &Context<'_>,
    terms: &Terms,
    wallet: &Wallet,
    amount: Amount,
) -> Result<Built, Error> {
    let amount = match &terms.step {
        Some(step) => round_down(&amount, step),
        None => amount,
    };
    if cmp(&amount, &terms.min).is_lt() {
        return Ok(Err(BatchSkipReason::BelowMinimum));
    }
    let from = format!(
        "{} \u{b7} {}",
        exchange_name(cx.scope.exchange),
        cx.scope.account.label
    );
    Ok(Ok(PlannedOp {
        from,
        to: wallet.address.clone(),
        usd: usd_of(&amount, &cx.price)?,
        fee_usd: usd_of(&terms.fee, &cx.price)?,
        route: Route::Withdraw {
            network: cx.token.network.key.clone(),
            code: cx.token.network.code,
            client_id: client_id(),
            fee: terms.fee.clone(),
        },
        problem: (!terms.enabled).then_some(BatchOpError::Disabled),
        wallet: wallet.clone(),
        amount,
    }))
}

/// A withdrawal pays the amount and the fee from the account: the operations past what it holds would fail.
fn mark_over(ops: &mut [PlannedOp], terms: &Terms, available: &Amount) {
    let mut used: Amount = ("0".to_owned(), 0);
    for op in ops {
        used = plus(&used, &plus(&op.amount, &terms.fee));
        if cmp(&used, available).is_gt() && op.problem.is_none() {
            op.problem = Some(BatchOpError::LowBalance);
        }
    }
}

fn plan_request(request: &BatchRequest) -> TransferPlanRequest {
    TransferPlanRequest {
        direction: request.direction,
        exchange: request.exchange.clone(),
        wallet_ids: request.wallet_ids.clone(),
        account_id: request.account_id.clone(),
        token: request.token.clone(),
        amount: request.amount.clone(),
        roll: request.roll,
    }
}

fn scope_of(database: &Database, request: &BatchRequest) -> Result<Scope, Error> {
    let scope = TransferScope {
        direction: request.direction,
        exchange: request.exchange.clone(),
        wallet_ids: request.wallet_ids.clone(),
        account_id: request.account_id.clone(),
    };
    read(database, &scope)
}

/// The terms of the withdrawal; none (and no withdrawal) where the exchange does not list the network.
fn terms_of(cx: &Context<'_>) -> Result<Option<Terms>, Error> {
    if cx.scope.direction == TransferDirection::Deposit {
        return Ok(None);
    }
    let terms = cx.node.terms(
        cx.scope.exchange,
        &cx.scope.account.id,
        &cx.token.asset,
        cx.token.network.code,
    )?;
    terms.map(Some).ok_or(Error::Unsupported)
}

fn build(cx: &Context<'_>, planned: &Planned) -> Result<(Vec<PlannedOp>, Vec<BatchSkip>), Error> {
    let terms = terms_of(cx)?;
    let (mut ops, mut skipped) = (Vec::new(), Vec::new());
    for (wallet, row) in cx.scope.wallets.iter().zip(&planned.rows) {
        let built = match (row, &terms) {
            (Row::Ready(amount), Some(terms)) => withdraw_op(cx, terms, wallet, amount.clone())?,
            (Row::Ready(amount), None) => deposit_op(cx, wallet, amount.clone())?,
            (other, _) => Err(skip_of(other).unwrap_or(BatchSkipReason::LowBalance)),
        };
        match built {
            Ok(op) => ops.push(op),
            Err(reason) => skipped.push(BatchSkip {
                label: wallet.label.clone(),
                reason,
            }),
        }
    }
    if let (Some(terms), Some(available)) = (&terms, &cx.token.available) {
        mark_over(&mut ops, terms, available);
    }
    Ok((ops, skipped))
}

/// The operations of `request` and the wallets left out, as the stored data and the node say now.
pub(super) fn prepare(
    database: &Database,
    node: &dyn BatchNode,
    request: &BatchRequest,
    now_ms: u64,
) -> Result<Prepared, Error> {
    let scope = scope_of(database, request)?;
    let planned = planned(&scope, &plan_request(request))?;
    let cx = Context {
        database,
        node,
        scope: &scope,
        token: &planned.token,
        price: asset_usd(database, &planned.token.asset, now_ms)?,
        now_ms,
    };
    let (ops, skipped) = build(&cx, &planned)?;
    Ok(Prepared {
        request: request.clone(),
        exchange: scope.exchange,
        account_id: scope.account.id.clone(),
        token: planned.token.clone(),
        ops,
        skipped,
    })
}
