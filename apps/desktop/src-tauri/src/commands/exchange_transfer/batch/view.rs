//! What the window gets of a batch (B01): the preview of the prepared operations, the dry run, the queue. Amounts are
//! exact; USD values are summed exactly and the screen rounds them.

use super::prepare::{PlannedOp, Prepared};
use super::{BatchOp, BatchPreview, DryRunRow};
use crate::commands::wallets::{TokenAmount, UsdAmount};
use crate::limits::Usd;

pub(super) fn usd_amount(usd: &Usd) -> UsdAmount {
    let (raw, decimals) = usd.raw();
    UsdAmount {
        raw: raw.to_owned(),
        decimals,
    }
}

/// The sum of `values`.
pub(super) fn total(values: impl Iterator<Item = Usd>) -> Usd {
    values.fold(Usd::zero(), |sum, value| sum.plus(&value))
}

fn op(planned: &PlannedOp) -> BatchOp {
    BatchOp {
        wallet_id: planned.wallet.id.clone(),
        from: planned.from.clone(),
        to: planned.to.clone(),
        amount: TokenAmount {
            raw: planned.amount.0.clone(),
            decimals: planned.amount.1,
        },
        usd: usd_amount(&planned.usd),
        fee_usd: usd_amount(&planned.fee_usd),
    }
}

pub(super) fn preview(prepared: &Prepared) -> BatchPreview {
    let mut recipients: Vec<&str> = prepared.ops.iter().map(|op| op.to.as_str()).collect();
    recipients.sort_unstable();
    recipients.dedup();
    BatchPreview {
        direction: prepared.request.direction,
        exchange: prepared.exchange.as_str().to_owned(),
        asset: prepared.token.asset.clone(),
        ops: prepared.ops.iter().map(op).collect(),
        skipped: prepared.skipped.clone(),
        total_usd: usd_amount(&total(prepared.ops.iter().map(|op| op.usd.clone()))),
        fees_usd: usd_amount(&total(prepared.ops.iter().map(|op| op.fee_usd.clone()))),
        recipients: u32::try_from(recipients.len()).unwrap_or(u32::MAX),
    }
}

pub(super) fn dry_run_rows(prepared: &Prepared) -> Vec<DryRunRow> {
    prepared
        .ops
        .iter()
        .map(|op| DryRunRow {
            wallet_id: op.wallet.id.clone(),
            error: op.problem,
        })
        .collect()
}
