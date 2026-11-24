//! The funding account before a withdrawal of OKX or KuCoin (E10, ADR 0068). Both exchanges pay a withdrawal only
//! from the funding account, while the coin may sit on the trading account. The permit of each such withdrawal
//! carries one transfer of its coin, trading → funding, up to its amount and its fee; just before the withdrawal the
//! queue reads the funding account and moves what it lacks, inside the same run. The read is the guard against a
//! repeat: a transfer that went through without an answer is on the funding account at the next read, so a resumed
//! operation moves nothing more (and the exchange refuses a repeated id anyway).

use super::super::ExchangeTransferError as Error;
use super::node::TopUpCall;
use super::prepare::{PlannedOp, Route};
use super::queue::Runner;
use crate::commands::spot::math::{Amount, cmp, minus, plus, text};
use crate::runs::PermittedWithdrawal;
use crate::signer::exchange::{Decimal, ExchangeId, has_transfers};

/// The core's id of the transfer of a withdrawal: its own id with another first letter.
fn top_up_id(client_id: &str) -> String {
    format!("t{}", client_id.get(1..).unwrap_or_default())
}

/// What the funding account must hold for the withdrawal: its amount and the exchange's fee.
fn need(op: &PlannedOp, fee: &Amount) -> Amount {
    plus(&op.amount, fee)
}

/// `permitted` with its transfer on an exchange that pays from the funding account; as it is elsewhere.
pub(super) fn with_top_up(
    exchange: ExchangeId,
    op: &PlannedOp,
    permitted: PermittedWithdrawal,
) -> Result<PermittedWithdrawal, Error> {
    let Route::Withdraw { client_id, fee, .. } = &op.route else {
        return Err(Error::Unsupported);
    };
    if !has_transfers(exchange) {
        return Ok(permitted);
    }
    let cap = Decimal::parse(&text(&need(op, fee))).ok_or(Error::BadAmount)?;
    permitted
        .with_top_up(cap, top_up_id(client_id))
        .ok_or(Error::Unsupported)
}

/// Moves what the funding account lacks for the withdrawal `op` of `account`, inside `run`; nothing elsewhere.
pub(super) fn top_up_first(
    cx: &Runner<'_>,
    run: &str,
    op: &PlannedOp,
    (exchange, account, coin): (ExchangeId, &str, &str),
) -> Result<(), Error> {
    let Route::Withdraw { client_id, fee, .. } = &op.route else {
        return Ok(());
    };
    if !has_transfers(exchange) {
        return Ok(());
    }
    let need = need(op, fee);
    let free = cx.node.funding_free(exchange, account, coin)?;
    if !cmp(&need, &free).is_gt() {
        return Ok(());
    }
    let call = TopUpCall {
        exchange,
        account: account.to_owned(),
        run: run.to_owned(),
        coin: coin.to_owned(),
        amount: text(&minus(&need, &free)),
        client_id: top_up_id(client_id),
    };
    cx.node.top_up(&call).map(|_| ())
}
