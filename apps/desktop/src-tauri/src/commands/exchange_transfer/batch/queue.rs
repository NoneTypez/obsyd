//! The queue of a batch (B01, ADR 0067): one batch at a time in this process. `start_with` prepares the operations
//! again, checks the typed number (ADR 0020), permits one run of exactly them and sends them one after another;
//! `cancel_with` stops it before the next operation and ends the run; `resume_with` permits what was cancelled or
//! failed under a new run, after it has made sure a failed one did not go through after all.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use super::super::ExchangeTransferError as Error;
use super::super::scope::{Events, open};
use super::node::BatchNode;
use super::prepare::{PlannedOp, Prepared, prepare};
use super::view::{dry_run_rows, preview, total, usd_amount};
use super::{
    BatchDryRun, BatchOpError, BatchOpState, BatchOpStatus, BatchPhase, BatchPreview, BatchRequest,
    BatchState,
};
use crate::commands::VaultHandle;
use crate::limits::{LimitInput, RunLimits, Usd};
use crate::runs::RunBook;
use crate::signer::exchange::ExchangeId;

/// The time a batch's run may take ([[0020]]: the default time limit of a run).
const BATCH_HOURS: u32 = 6;

/// One operation of the queue and what became of it.
#[derive(Debug, Clone)]
pub(super) struct Item {
    pub op: PlannedOp,
    pub status: BatchOpStatus,
    pub error: Option<BatchOpError>,
    /// The hash (a deposit) or the exchange's id (a withdrawal), and when it was sent.
    pub sent: Option<(String, u64)>,
    /// The run that sent (or tried to send) it, and when it was tried.
    pub run: Option<String>,
    pub tried: Option<u64>,
}

pub(super) struct Batch {
    pub preview: BatchPreview,
    pub exchange: ExchangeId,
    pub account_id: String,
    pub asset: String,
    pub limits: LimitInput,
    pub items: Vec<Item>,
    pub phase: BatchPhase,
}

impl Batch {
    fn new(prepared: Prepared, limits: LimitInput) -> Self {
        let items = prepared
            .ops
            .iter()
            .map(|op| Item {
                op: op.clone(),
                status: BatchOpStatus::Queued,
                error: None,
                sent: None,
                run: None,
                tried: None,
            })
            .collect();
        Self {
            preview: preview(&prepared),
            exchange: prepared.exchange,
            account_id: prepared.account_id,
            asset: prepared.token.asset,
            limits,
            items,
            phase: BatchPhase::Running,
        }
    }

    /// What the sent operations have spent: their amounts and fees in USD.
    pub fn spent(&self) -> Usd {
        let sent = self.items.iter().filter(|item| item.sent.is_some());
        total(sent.map(|item| item.op.usd.plus(&item.op.fee_usd)))
    }

    pub fn state(&self) -> BatchState {
        let limit =
            Usd::parse(self.limits.max_usd.as_deref().unwrap_or("0")).unwrap_or_else(Usd::zero);
        BatchState {
            preview: self.preview.clone(),
            ops: self
                .items
                .iter()
                .map(|item| BatchOpState {
                    wallet_id: item.op.wallet.id.clone(),
                    status: item.status,
                    error: item.error,
                })
                .collect(),
            phase: self.phase,
            spent_usd: usd_amount(&self.spent()),
            limit_usd: usd_amount(&limit),
        }
    }
}

/// The batch of this process, the cancel of its queue and whether a queue runs.
#[derive(Default)]
pub struct BatchBook {
    batch: Mutex<Option<Batch>>,
    cancel: AtomicBool,
    running: AtomicBool,
}

pub(super) fn guard<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl BatchBook {
    pub(super) fn batch(&self) -> MutexGuard<'_, Option<Batch>> {
        guard(&self.batch)
    }

    pub(super) fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::SeqCst)
    }

    /// The state of the batch of this process, if there is one.
    pub fn state(&self) -> Option<BatchState> {
        self.batch().as_ref().map(Batch::state)
    }
}

/// Holds the book while a queue runs.
struct Running<'a>(&'a BatchBook);

impl<'a> Running<'a> {
    fn take(book: &'a BatchBook) -> Result<Self, Error> {
        book.running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map_err(|_| Error::Busy)?;
        book.cancel.store(false, Ordering::SeqCst);
        Ok(Self(book))
    }
}

impl Drop for Running<'_> {
    fn drop(&mut self) {
        self.0.running.store(false, Ordering::SeqCst);
    }
}

/// What the queue runs with: the vault, the runs, the node, the clock, where the progress goes, and how long it
/// waits for confirmations (rounds and the pause between them).
pub struct Runner<'a> {
    pub vault: &'a VaultHandle,
    pub runs: &'a RunBook,
    pub node: &'a dyn BatchNode,
    pub batches: &'a BatchBook,
    pub now: &'a dyn Fn() -> u64,
    pub progress: &'a dyn Fn(&BatchState),
    pub confirm_rounds: u32,
    pub pause: Duration,
}

/// The limits of a batch as a run takes them: the person's spend and operations, six hours.
fn limits_of(request: &BatchRequest, now_ms: u64) -> Result<LimitInput, Error> {
    let limits = LimitInput {
        max_usd: Some(request.limits.max_usd.trim().to_owned()),
        max_actions: Some(request.limits.max_operations),
        hours: Some(BATCH_HOURS),
    };
    RunLimits::new(&limits, now_ms).map_err(|_| Error::BadLimits)?;
    Ok(limits)
}

pub fn preview_with(
    vault: &VaultHandle,
    node: &dyn BatchNode,
    request: &BatchRequest,
    now_ms: u64,
) -> (Result<BatchPreview, Error>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events)
        .and_then(|database| prepare(&database, node, request, now_ms))
        .map(|prepared| preview(&prepared));
    (result, events)
}

/// The dry run: the operations prepared again, each with why it would fail; nothing is signed or sent.
pub fn dry_run_with(
    vault: &VaultHandle,
    node: &dyn BatchNode,
    request: &BatchRequest,
    now_ms: u64,
) -> (Result<BatchDryRun, Error>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events)
        .and_then(|database| prepare(&database, node, request, now_ms))
        .map(|prepared| BatchDryRun {
            preview: preview(&prepared),
            rows: dry_run_rows(&prepared),
        });
    (result, events)
}

pub fn start_with(
    cx: &Runner<'_>,
    request: &BatchRequest,
    typed: u32,
) -> (Result<BatchState, Error>, Events) {
    let mut events = Vec::new();
    let result = Running::take(cx.batches).and_then(|_running| {
        let database = open(cx.vault, &mut events)?;
        let limits = limits_of(request, (cx.now)())?;
        let prepared = prepare(&database, cx.node, request, (cx.now)())?;
        if prepared.ops.is_empty() {
            return Err(Error::NothingToSend);
        }
        if usize::try_from(typed).ok() != Some(prepared.ops.len()) {
            return Err(Error::TypedMismatch);
        }
        *cx.batches.batch() = Some(Batch::new(prepared, limits));
        let all: Vec<usize> =
            (0..cx.batches.batch().as_ref().map_or(0, |b| b.items.len())).collect();
        super::send::run(cx, &database, &all, &mut events)
    });
    (result, events)
}

/// «Resume» after a cancel or a stop, «Retry failed» after failures: what is left, confirmed by its number, under a
/// new run.
pub fn resume_with(cx: &Runner<'_>, typed: u32) -> (Result<BatchState, Error>, Events) {
    let mut events = Vec::new();
    let result = Running::take(cx.batches).and_then(|_running| {
        let database = open(cx.vault, &mut events)?;
        super::confirm::settle_unsure(cx, &database)?;
        let left: Vec<usize> = {
            let batch = cx.batches.batch();
            let batch = batch.as_ref().ok_or(Error::NoBatch)?;
            (0..batch.items.len())
                .filter(|&at| {
                    matches!(
                        batch.items[at].status,
                        BatchOpStatus::Cancelled | BatchOpStatus::Failed
                    )
                })
                .collect()
        };
        if left.is_empty() {
            return Err(Error::NothingToSend);
        }
        if usize::try_from(typed).ok() != Some(left.len()) {
            return Err(Error::TypedMismatch);
        }
        super::send::run(cx, &database, &left, &mut events)
    });
    (result, events)
}

/// «Cancel batch»: the queue stops before its next operation and its run ends.
pub fn cancel_with(batches: &BatchBook) -> Result<(), Error> {
    if !batches.running.load(Ordering::SeqCst) {
        return Err(Error::NoBatch);
    }
    batches.cancel.store(true, Ordering::SeqCst);
    Ok(())
}
