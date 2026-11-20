//! A batch of new wallets for the generation dialog (W03, ADR 0044): every chosen network in one database
//! transaction, progress as counts only (at most every 1 % and always the last), a cancel between two wallets that
//! rolls the whole batch back. Keys go from the vault into private-key records; nothing but counts leaves.

use std::sync::atomic::{AtomicBool, Ordering};

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};
use tauri_specta::Event;

use super::flow::{MAX_COUNT, audit, from_db, generate_one, open_database};
use super::{ChainKey, GeneratedCount, WalletError};
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GenerateBatch {
    pub chains: Vec<ChainKey>,
    /// Wallets per network, 1 to 1000.
    pub count: u32,
}

/// How far the batch has got. The only thing the event carries.
#[derive(Debug, Clone, Copy, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct GenerationProgress {
    pub done: u32,
    pub total: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GenerationReport {
    pub created: Vec<GeneratedCount>,
}

/// The flag of «Cancel»: set by `cancel_generation` without the vault lock, read between two wallets.
#[derive(Debug, Default)]
pub struct GenerationCancel(pub AtomicBool);

/// The networks the core can make keys for; N03–N07 add theirs.
pub fn generation_networks() -> Vec<ChainKey> {
    vec![ChainKey::Evm]
}

/// The chosen networks once each, in the order given; refused without a network or outside 1 to 1000 per network.
fn networks_of(request: &GenerateBatch) -> Result<Vec<ChainKey>, WalletError> {
    let mut chains: Vec<ChainKey> = Vec::new();
    for chain in &request.chains {
        if !chains.contains(chain) {
            chains.push(*chain);
        }
    }
    if chains.is_empty() || !(1..=MAX_COUNT).contains(&request.count) {
        return Err(WalletError::CountOutOfRange);
    }
    Ok(chains)
}

/// The stored network key of each network (the audit names networks and counts only).
fn stored_key(chain: ChainKey) -> &'static str {
    match chain {
        ChainKey::Evm => crate::signer::evm::CHAIN_KEY,
    }
}

fn audit_details(created: &[GeneratedCount]) -> String {
    let counts: Vec<String> = created
        .iter()
        .map(|c| format!("{}={}", stored_key(c.chain), c.count))
        .collect();
    format!("chains={}", counts.join(","))
}

/// Makes `count` wallets in each chosen network, all in one transaction: a cancel or a failure stores none.
pub fn generate_batch_with(
    vault: &mut AppVault,
    request: &GenerateBatch,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u32, u32),
) -> Result<GenerationReport, WalletError> {
    let chains = networks_of(request)?;
    let total = request.count * u32::try_from(chains.len()).unwrap_or(u32::MAX);
    let step = total.div_ceil(100).max(1);
    let database = open_database(vault)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let mut done = 0;
    let mut created = Vec::new();
    for chain in chains {
        for _ in 0..request.count {
            if cancel.load(Ordering::SeqCst) {
                return Err(WalletError::Cancelled);
            }
            generate_one(vault, &database, chain)?;
            done += 1;
            if done % step == 0 || done == total {
                progress(done, total);
            }
        }
        created.push(GeneratedCount {
            chain,
            count: request.count,
        });
    }
    audit(&database, "generate", &audit_details(&created))?;
    batch.commit().map_err(from_db)?;
    Ok(GenerationReport { created })
}

/// The networks the generation dialog offers.
#[tauri::command]
#[specta::specta]
pub fn list_generation_networks() -> Vec<ChainKey> {
    generation_networks()
}

/// Makes a batch of new wallets in the pool; the window hears `GenerationProgress` meanwhile. Counts only come back.
#[tauri::command]
#[specta::specta]
pub async fn generate_wallets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    cancel: State<'_, GenerationCancel>,
    request: GenerateBatch,
) -> Result<GenerationReport, WalletError> {
    cancel.0.store(false, Ordering::SeqCst);
    let (outer, events) = vault.call(|v| {
        Ok(generate_batch_with(
            v,
            &request,
            &cancel.0,
            &mut |done, total| {
                let _ = GenerationProgress { done, total }.emit(&app);
            },
        ))
    });
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}

/// «Cancel» of the generation dialog: the running batch stops before its next wallet and stores nothing.
#[tauri::command]
#[specta::specta]
pub fn cancel_generation(cancel: State<'_, GenerationCancel>) {
    cancel.0.store(true, Ordering::SeqCst);
}
