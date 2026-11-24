//! The Tauri commands of the batch screen (B01, ADR 0067). The sidecar is asked on a blocking thread outside the vault
//! lock, so its `sign_request` and `sign_exchange_request` reach the vault meanwhile. `start_batch` and
//! `resume_batch` are the only commands of the window that move money; both take the typed number of operations,
//! and `BatchProgress` tells the window how the queue goes.

use std::time::Duration;

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_specta::Event;

use super::super::ExchangeTransferError as Error;
use super::super::scope::Events;
use super::node::{BatchNode, SidecarBatch, timeout_of};
use super::queue::{BatchBook, Runner};
use super::{
    BatchDryRun, BatchPreview, BatchRequest, BatchState, cancel_with, dry_run_with, preview_with,
    resume_with, start_with,
};
use crate::commands::vault::emit_events;
use crate::commands::{SidecarSlot, VaultHandle};
use crate::runs::RunBook;
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock};

/// How often and how long the queue asks after what it sent: twelve times, five seconds apart.
const CONFIRM_ROUNDS: u32 = 12;
const CONFIRM_PAUSE: Duration = Duration::from_secs(5);

/// The batch as it goes: every operation's status, the phase, what it has spent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct BatchProgress {
    pub state: BatchState,
}

type Flow<T> = dyn FnOnce(&AppHandle, &dyn BatchNode) -> (Result<T, Error>, Events) + Send;

async fn with_node<T: Send + 'static>(app: AppHandle, flow: Box<Flow<T>>) -> Result<T, Error> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let ask = |method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, timeout_of(method)),
            None => Err(SidecarError::NotRunning),
        };
        let node = SidecarBatch::new(ask, None);
        let (result, events) = flow(&app, &node);
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(Error::Storage))
}

fn now() -> u64 {
    SystemClock.now_ms()
}

fn emit(app: &AppHandle, state: &BatchState) {
    let _ = BatchProgress {
        state: state.clone(),
    }
    .emit(app);
}

/// «Preview»: the operations, the totals and fees in USD, the recipients, the wallets left out and why.
#[tauri::command]
#[specta::specta]
pub async fn preview_batch(app: AppHandle, request: BatchRequest) -> Result<BatchPreview, Error> {
    with_node(
        app,
        Box::new(move |app, node| preview_with(&app.state::<VaultHandle>(), node, &request, now())),
    )
    .await
}

/// «Run dry run»: every operation checked without signing or sending anything.
#[tauri::command]
#[specta::specta]
pub async fn dry_run_batch(app: AppHandle, request: BatchRequest) -> Result<BatchDryRun, Error> {
    with_node(
        app,
        Box::new(move |app, node| dry_run_with(&app.state::<VaultHandle>(), node, &request, now())),
    )
    .await
}

fn runner<'a>(
    app: &'a AppHandle,
    node: &'a dyn BatchNode,
    progress: &'a dyn Fn(&BatchState),
) -> Runner<'a> {
    Runner {
        vault: app.state::<VaultHandle>().inner(),
        runs: app.state::<RunBook>().inner(),
        node,
        batches: app.state::<BatchBook>().inner(),
        now: &now,
        progress,
        confirm_rounds: CONFIRM_ROUNDS,
        pause: CONFIRM_PAUSE,
    }
}

/// «Send» of the confirmation: `typed` must be the number of operations; `BatchProgress` while they go.
#[tauri::command]
#[specta::specta]
pub async fn start_batch(
    app: AppHandle,
    request: BatchRequest,
    typed: u32,
) -> Result<BatchState, Error> {
    with_node(
        app,
        Box::new(move |app, node| {
            let progress = |state: &BatchState| emit(app, state);
            start_with(&runner(app, node, &progress), &request, typed)
        }),
    )
    .await
}

/// «Resume» or «Retry failed»: what is left, confirmed by its number, under a new permit.
#[tauri::command]
#[specta::specta]
pub async fn resume_batch(app: AppHandle, typed: u32) -> Result<BatchState, Error> {
    with_node(
        app,
        Box::new(move |app, node| {
            let progress = |state: &BatchState| emit(app, state);
            resume_with(&runner(app, node, &progress), typed)
        }),
    )
    .await
}

/// «Cancel batch»: the queue stops before its next operation and its run ends.
#[tauri::command]
#[specta::specta]
pub fn cancel_batch(batches: State<'_, BatchBook>) -> Result<(), Error> {
    cancel_with(&batches)
}

/// The batch of this process as it stands (none before the first one).
#[tauri::command]
#[specta::specta]
pub fn batch_state(batches: State<'_, BatchBook>) -> Option<BatchState> {
    batches.state()
}
