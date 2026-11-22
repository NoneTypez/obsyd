//! The import of key lines (W04, ADR 0045; the core function of N01, ADR 0036): each non-blank line is judged by
//! its form; EVM keys, Bitcoin WIF (N03, ADR 0054), Solana keypairs (N04, ADR 0055), TON secret keys (N05,
//! ADR 0056), `cosmos:` lines (N06, ADR 0057) and Sui Ed25519 keys (N07, ADR 0058) are stored in one transaction,
//! every other line is refused by number and reason. Progress
//! goes out as counts at most every 1 % and always at the end; a cancel between two lines stores nothing.

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use specta::Type;
use tauri_specta::Event;

use super::super::flow::{
    audit, from_db, open_database, store_bitcoin, store_cosmos, store_evm, store_solana, store_sui,
    store_ton,
};
use super::super::{ChainKey, ImportReport, LineRefusal, RefusedLine, WalletError};
use super::detect::{KeyShape, classify};
use crate::commands::AppVault;
use crate::db::{Database, WalletOrigin, Wallets};
use crate::signer::bitcoin::BitcoinAddress;
use crate::signer::cosmos::CosmosAddress;
use crate::signer::evm::EvmAddress;
use crate::signer::solana::SolanaAddress;
use crate::signer::sui::SuiAddress;
use crate::signer::ton::TonAddress;
use crate::vault::{
    BitcoinKey, BitcoinKeyRefusal, CosmosKey, EvmKey, EvmKeyRefusal, SolanaKey, SuiKey,
    SuiKeyRefusal, TonKey,
};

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

fn evm_refusal(reason: EvmKeyRefusal) -> LineRefusal {
    match reason {
        EvmKeyRefusal::Format => LineRefusal::Format,
        EvmKeyRefusal::OutOfRange => LineRefusal::OutOfRange,
    }
}

fn bitcoin_refusal(reason: BitcoinKeyRefusal) -> LineRefusal {
    match reason {
        BitcoinKeyRefusal::Format => LineRefusal::Format,
        BitcoinKeyRefusal::OutOfRange => LineRefusal::OutOfRange,
        BitcoinKeyRefusal::Testnet => LineRefusal::Unsupported,
    }
}

/// Whether a wallet of the network already has the address: such a key is refused before its secret is written.
fn taken(database: &Database, chain: ChainKey, address: &str) -> Result<bool, WalletError> {
    let found = Wallets::new(database.clone()).find(chain.stored(), address);
    Ok(found.map_err(from_db)?.is_some())
}

fn import_evm(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    let key = match EvmKey::parse(text) {
        Ok(key) => key,
        Err(reason) => return Ok(Some(evm_refusal(reason))),
    };
    let address = EvmAddress::from_public_key(&key.public_key()).to_string();
    if taken(database, ChainKey::Evm, &address)? {
        return Ok(Some(LineRefusal::Duplicate));
    }
    report
        .accepted
        .push(store_evm(vault, database, key, WalletOrigin::Imported)?);
    Ok(None)
}

/// A WIF line (N03): the address is the P2WPKH of the compressed key, whichever form the line has.
fn import_bitcoin(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    let key = match BitcoinKey::parse_wif(text) {
        Ok(key) => key,
        Err(reason) => return Ok(Some(bitcoin_refusal(reason))),
    };
    let address = BitcoinAddress::from_key_hash(&key.key_hash()).to_string();
    if taken(database, ChainKey::Bitcoin, &address)? {
        return Ok(Some(LineRefusal::Duplicate));
    }
    report
        .accepted
        .push(store_bitcoin(vault, database, key, WalletOrigin::Imported)?);
    Ok(None)
}

/// A keypair line (N04): base58 or a `solana-keygen` array; a public half that does not match is a format.
fn import_solana(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    let Ok(key) = SolanaKey::parse(text) else {
        return Ok(Some(LineRefusal::Format));
    };
    let address = SolanaAddress::from_public_key(&key.public_key()).to_string();
    if taken(database, ChainKey::Solana, &address)? {
        return Ok(Some(LineRefusal::Duplicate));
    }
    report
        .accepted
        .push(store_solana(vault, database, key, WalletOrigin::Imported)?);
    Ok(None)
}

/// A secret key line (N05): 128 hex digits; a public half that does not match is a format.
fn import_ton(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    let Ok(key) = TonKey::parse(text) else {
        return Ok(Some(LineRefusal::Format));
    };
    let address = TonAddress::of_wallet(&key.public_key()).to_string();
    if taken(database, ChainKey::Ton, &address)? {
        return Ok(Some(LineRefusal::Duplicate));
    }
    report
        .accepted
        .push(store_ton(vault, database, key, WalletOrigin::Imported)?);
    Ok(None)
}

/// A `cosmos:` line (N06): the address is the account of the key hash; zero or a number from the order up is a
/// format, as for EVM.
fn import_cosmos(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    let Ok(key) = CosmosKey::parse(text) else {
        return Ok(Some(LineRefusal::Format));
    };
    let address = CosmosAddress::from_key_hash(&key.key_hash()).to_string();
    if taken(database, ChainKey::Cosmos, &address)? {
        return Ok(Some(LineRefusal::Duplicate));
    }
    report
        .accepted
        .push(store_cosmos(vault, database, key, WalletOrigin::Imported)?);
    Ok(None)
}

/// A Sui line (N07): Ed25519 only; a key of another scheme is `Unsupported` (Q71).
fn import_sui(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    let key = match SuiKey::parse(text) {
        Ok(key) => key,
        Err(SuiKeyRefusal::Scheme) => return Ok(Some(LineRefusal::Unsupported)),
        Err(SuiKeyRefusal::Format) => return Ok(Some(LineRefusal::Format)),
    };
    let address = SuiAddress::from_public_key(&key.public_key()).to_string();
    if taken(database, ChainKey::Sui, &address)? {
        return Ok(Some(LineRefusal::Duplicate));
    }
    report
        .accepted
        .push(store_sui(vault, database, key, WalletOrigin::Imported)?);
    Ok(None)
}

/// Judges one line by its form.
fn import_line(
    vault: &mut AppVault,
    database: &Database,
    text: &str,
    report: &mut ImportReport,
) -> Result<Option<LineRefusal>, WalletError> {
    match classify(text) {
        Ok(KeyShape::Evm) => import_evm(vault, database, text, report),
        Ok(KeyShape::Bitcoin) => import_bitcoin(vault, database, text, report),
        Ok(KeyShape::Solana) => import_solana(vault, database, text, report),
        Ok(KeyShape::Ton) => import_ton(vault, database, text, report),
        Ok(KeyShape::Cosmos) => import_cosmos(vault, database, text, report),
        Ok(KeyShape::Sui) => import_sui(vault, database, text, report),
        Err(reason) => Ok(Some(reason)),
    }
}

/// Counts and networks only: `count=3; evm=2; bitcoin=1; solana=0; cosmos=0; ton=0; sui=0; refused=4`.
fn audit_details(report: &ImportReport) -> String {
    let per_network: Vec<String> = ChainKey::ALL
        .iter()
        .map(|chain| {
            let count = report
                .accepted
                .iter()
                .filter(|w| w.chain_key == *chain)
                .count();
            format!("{}={count}", chain.stored())
        })
        .collect();
    format!(
        "count={}; {}; refused={}",
        report.accepted.len(),
        per_network.join("; "),
        report.refused.len()
    )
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
    audit(&database, "import", &audit_details(&report))?;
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
