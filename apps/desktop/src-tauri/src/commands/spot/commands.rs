//! The Tauri commands of the spot tab (E07). The sidecar is asked on a blocking thread outside the vault lock, so
//! its `sign_exchange_request` reaches the vault meanwhile; `SaleProgress` tells the window how each asset goes.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_specta::Event;

use super::assets::Events;
use super::node::{SPOT_CALL_TIMEOUT, SidecarSpot, SpotNode};
use super::{
    OrderQuote, OrderRequest, PlacedOrder, SalePreview, SaleReport, SaleRequest, SaleStatus,
    SpotError, SpotRow, place_with, preview_with, quote_with, retry_with, run_with,
    spot_assets_with,
};
use crate::commands::vault::emit_events;
use crate::commands::{SidecarSlot, VaultHandle};
use crate::runs::RunBook;
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock};

use super::SaleGate;

/// How one asset of a running sale goes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct SaleProgress {
    pub asset: String,
    pub status: SaleStatus,
}

type Flow<T> = dyn FnOnce(&AppHandle, &dyn SpotNode) -> (Result<T, SpotError>, Events) + Send;

async fn with_node<T: Send + 'static>(app: AppHandle, flow: Box<Flow<T>>) -> Result<T, SpotError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let node = SidecarSpot::new(|method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, SPOT_CALL_TIMEOUT),
            None => Err(SidecarError::NotRunning),
        });
        let (result, events) = flow(&app, &node);
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(SpotError::Storage))
}

fn now() -> u64 {
    SystemClock.now_ms()
}

/// The rows of the spot tab, from the stored balances.
#[tauri::command]
#[specta::specta]
pub async fn spot_assets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    exchange: String,
) -> Result<Vec<SpotRow>, SpotError> {
    let (result, events) = spot_assets_with(&vault, &exchange);
    emit_events(&app, events);
    result
}

/// The estimate of an order: its total, fee and what the account has free.
#[tauri::command]
#[specta::specta]
pub async fn quote_order(app: AppHandle, request: OrderRequest) -> Result<OrderQuote, SpotError> {
    with_node(
        app,
        Box::new(move |app, node| quote_with(&app.state::<VaultHandle>(), node, &request)),
    )
    .await
}

/// «Place order»: a run of exactly this order; the core signs it inside the run.
#[tauri::command]
#[specta::specta]
pub async fn place_order(app: AppHandle, request: OrderRequest) -> Result<PlacedOrder, SpotError> {
    with_node(
        app,
        Box::new(move |app, node| {
            let (vault, book) = (app.state::<VaultHandle>(), app.state::<RunBook>());
            place_with(&vault, &book, node, &request, &now)
        }),
    )
    .await
}

/// «Preview»: the orders of a sale, their proceeds and fees, and the assets under the exchange minimum.
#[tauri::command]
#[specta::specta]
pub async fn preview_sale(app: AppHandle, request: SaleRequest) -> Result<SalePreview, SpotError> {
    with_node(
        app,
        Box::new(move |app, node| preview_with(&app.state::<VaultHandle>(), node, &request)),
    )
    .await
}

/// «Sell now»: `typed` must be the number of orders; `SaleProgress` while the orders go.
#[tauri::command]
#[specta::specta]
pub async fn run_sale(
    app: AppHandle,
    request: SaleRequest,
    typed: u32,
) -> Result<SaleReport, SpotError> {
    with_node(
        app,
        Box::new(move |app, node| {
            let (vault, book, gate) = (
                app.state::<VaultHandle>(),
                app.state::<RunBook>(),
                app.state::<SaleGate>(),
            );
            let mut progress = |asset: &str, status| emit_progress(app, asset, status);
            run_with(
                &vault,
                &book,
                node,
                &gate,
                (&request, typed),
                &now,
                &mut progress,
            )
        }),
    )
    .await
}

/// «Retry failed»: the failed orders of the last sale; `typed` is their number.
#[tauri::command]
#[specta::specta]
pub async fn retry_sale(app: AppHandle, typed: u32) -> Result<SaleReport, SpotError> {
    with_node(
        app,
        Box::new(move |app, node| {
            let (vault, book, gate) = (
                app.state::<VaultHandle>(),
                app.state::<RunBook>(),
                app.state::<SaleGate>(),
            );
            let mut progress = |asset: &str, status| emit_progress(app, asset, status);
            retry_with(&vault, &book, node, &gate, typed, &now, &mut progress)
        }),
    )
    .await
}

/// «Stop»: the sale ends before its next order.
#[tauri::command]
#[specta::specta]
pub fn stop_sale(gate: State<'_, SaleGate>) {
    gate.stop();
}

fn emit_progress(app: &AppHandle, asset: &str, status: SaleStatus) {
    let _ = SaleProgress {
        asset: asset.to_owned(),
        status,
    }
    .emit(app);
}
