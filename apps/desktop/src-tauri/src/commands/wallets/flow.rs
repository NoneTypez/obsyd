//! The flows behind the wallet commands (N01, ADR 0036). A key goes from the vault straight into a private-key
//! record; the address is computed here from the public key and stored in its EIP-55 form (Q29). The audit log
//! gets the network and the counts, never an address or a line.

use std::sync::atomic::AtomicBool;

use super::{ChainKey, CreatedWallet, GenerateWallets, ImportReport, WalletError};
use crate::commands::AppVault;
use crate::db::{ActivityLog, Database, DbError, NewWallet, WalletOrigin, Wallets};
use crate::signer::evm::{CHAIN_KEY, EvmAddress};
use crate::vault::{EvmKey, VaultError, VaultState};

/// The most wallets one generation makes (ADR 0036 item 5).
pub const MAX_COUNT: u32 = 1000;
const AUDIT_CATEGORY: &str = "wallets";

fn from_vault(error: VaultError) -> WalletError {
    WalletError::from(error)
}

pub(super) fn from_db(error: DbError) -> WalletError {
    match error {
        DbError::Closed => WalletError::Locked,
        _ => WalletError::Storage,
    }
}

/// The database of an unlocked vault (an idle vault locks itself here first).
pub(super) fn open_database(vault: &mut AppVault) -> Result<Database, WalletError> {
    match vault.status().map_err(from_vault)? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(WalletError::Locked),
    }
}

/// Stores the key and its wallet in the pool.
pub(super) fn store(
    vault: &mut AppVault,
    database: &Database,
    key: EvmKey,
    address: EvmAddress,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let address = address.to_string();
    let secret_id = vault.put_evm_key(key).map_err(from_vault)?;
    let id = Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: CHAIN_KEY.to_owned(),
            address: address.clone(),
            secret_id,
            origin,
            label: String::new(),
        })
        .map_err(from_db)?;
    Ok(CreatedWallet {
        id,
        chain_key: ChainKey::Evm,
        address,
    })
}

/// One new key of the network, stored with its wallet in the pool (inside the caller's transaction).
pub(super) fn generate_one(
    vault: &mut AppVault,
    database: &Database,
    chain: ChainKey,
) -> Result<CreatedWallet, WalletError> {
    let ChainKey::Evm = chain;
    let key = EvmKey::generate().map_err(from_vault)?;
    let address = EvmAddress::from_public_key(&key.public_key());
    store(vault, database, key, address, WalletOrigin::Generated)
}

pub(super) fn audit(database: &Database, action: &str, details: &str) -> Result<(), WalletError> {
    ActivityLog::new(database.clone())
        .append(AUDIT_CATEGORY, action, details)
        .map(|_| ())
        .map_err(from_db)
}

pub fn generate_with(
    vault: &mut AppVault,
    request: &GenerateWallets,
) -> Result<Vec<CreatedWallet>, WalletError> {
    if !(1..=MAX_COUNT).contains(&request.count) {
        return Err(WalletError::CountOutOfRange);
    }
    let database = open_database(vault)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let mut created = Vec::new();
    for _ in 0..request.count {
        created.push(generate_one(vault, &database, request.chain)?);
    }
    audit(
        &database,
        "generate",
        &format!("chain={CHAIN_KEY}; count={}", created.len()),
    )?;
    batch.commit().map_err(from_db)?;
    Ok(created)
}

/// Imports EVM key lines without progress or cancel (N01, ADR 0036); the file import of W04 runs the same code.
pub fn import_evm_lines_with(
    vault: &mut AppVault,
    lines: &[&str],
) -> Result<ImportReport, WalletError> {
    super::import::import_lines_with(vault, lines, &AtomicBool::new(false), &mut |_, _| ())
}
