//! The import of key lines (W04, ADR 0045; the core function of N01, ADR 0036): each non-blank line is judged by
//! its form, EVM keys are stored in one transaction, every other line is refused by number and reason. Progress
//! goes out as counts at most every 1 % and always at the end; a cancel between two lines stores nothing.

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use specta::Type;
use tauri_specta::Event;

use super::super::flow::{audit, from_db, open_database, store};
use super::super::{ImportReport, LineRefusal, RefusedLine, WalletError};
use super::detect::{KeyShape, classify};
use crate::commands::AppVault;
use crate::db::{Database, WalletOrigin, Wallets};
use crate::signer::evm::{CHAIN_KEY, EvmAddress};
use crate::vault::{EvmKey, EvmKeyRefusal};

/// How far the import has got, in non-blank lines. The only thing the event carries.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct ImportProgress {
    pub done: u32,
    pub total: u32,
}

/// What the window learns of an import: how many wallets came in, and the refused lines by number and reason.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub accepted: u32,
    pub refused: Vec<RefusedLine>,
}

fn refusal(reason: EvmKeyRefusal) -> LineRefusal {
    match reason {
        EvmKeyRefusal::Format => LineRefusal::Format,
        EvmKeyRefusal::OutOfRange => LineRefusal::OutOfRange,
    }
}

/// Stores one EVM line, or tells why not. A key whose address is already stored is refused before its secret is
/// written.
fn import_evm(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    let key = match EvmKey::parse(text) {
        Ok(key) => key,
        Err(reason) => return Ok(Some(refusal(reason))),
    };
    let address = EvmAddress::from_public_key(&key.public_key());
    let wallets = Wallets::new(database.clone());
    if wallets
        .find(CHAIN_KEY, &address.to_string())
        .map_err(from_db)?
        .is_some()
    {
        return Ok(Some(LineRefusal::Duplicate));
    }
    let created = store(vault, database, key, address, WalletOrigin::Imported)?;
    report.accepted.push(created);
    Ok(None)
}

/// Judges one line; a network without keys in the core yet is `Unsupported` (N03–N07).
fn import_line(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    match classify(text) {
        Ok(KeyShape::Evm) => import_evm(vault, database, text, report),
        Ok(_) => Ok(Some(LineRefusal::Unsupported)),
        Err(reason) => Ok(Some(reason)),
    }
}

fn line_number(index: usize) -> u32 {
    u32::try_from(index + 1).unwrap_or(u32::MAX)
}

/// Imports key lines in one transaction (blank lines are skipped, line numbers count every line from 1).
pub fn import_lines_with(
    vault: &mut AppVault,
    lines: &[&str],
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u32, u32),
) -> Result<ImportReport, WalletError> {
    let total =
        u32::try_from(lines.iter().filter(|l| !l.trim().is_empty()).count()).unwrap_or(u32::MAX);
    let step = total.div_ceil(100).max(1);
    let database = open_database(vault)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let mut report = ImportReport {
        accepted: Vec::new(),
        refused: Vec::new(),
    };
    let mut done = 0;
    for (index, text) in lines.iter().enumerate() {
        let text = text.trim();
        if text.is_empty() {
            continue;
        }
        if cancel.load(Ordering::SeqCst) {
            return Err(WalletError::Cancelled);
        }
        if let Some(reason) = import_line(vault, &database, text, &mut report)? {
            let line = line_number(index);
            report.refused.push(RefusedLine { line, reason });
        }
        done += 1;
        if done % step == 0 || done == total {
            progress(done, total);
        }
    }
    let details = format!(
        "chain={CHAIN_KEY}; count={}; refused={}",
        report.accepted.len(),
        report.refused.len()
    );
    audit(&database, "import", &details)?;
    batch.commit().map_err(from_db)?;
    Ok(report)
}

/// Imports the text of a key file (a byte order mark is dropped; CRLF and LF both end a line).
pub fn import_text_with(
    vault: &mut AppVault,
    text: &str,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u32, u32),
) -> Result<ImportSummary, WalletError> {
    let lines: Vec<&str> = text.trim_start_matches('\u{feff}').lines().collect();
    let report = import_lines_with(vault, &lines, cancel, progress)?;
    Ok(ImportSummary {
        accepted: u32::try_from(report.accepted.len()).unwrap_or(u32::MAX),
        refused: report.refused,
    })
}
