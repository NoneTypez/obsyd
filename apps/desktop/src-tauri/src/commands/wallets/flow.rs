//! The flows behind the wallet commands (N01, ADR 0036). A key goes from the vault straight into a private-key
//! record; the address is computed here from the public key and stored in its EIP-55 form (Q29). The audit log
//! gets the network and the counts, never an address or a line.

use std::sync::atomic::AtomicBool;

use super::{ChainKey, CreatedWallet, GenerateWallets, ImportReport, WalletError};
use crate::commands::AppVault;
use crate::db::{ActivityLog, Database, DbError, NewWallet, WalletOrigin, Wallets};
use crate::signer::bitcoin::BitcoinAddress;
use crate::signer::cosmos::CosmosAddress;
use crate::signer::evm::EvmAddress;
use crate::signer::solana::SolanaAddress;
use crate::signer::sui::SuiAddress;
use crate::signer::ton::TonAddress;
use crate::vault::{
    BitcoinKey, CosmosKey, EvmKey, SecretId, SolanaKey, SuiKey, TonKey, VaultError, VaultState,
};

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

/// Stores the wallet of a key record in the pool.
fn store(
    database: &Database,
    secret_id: SecretId,
    chain: ChainKey,
    address: String,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let id = Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: chain.stored().to_owned(),
            address: address.clone(),
            secret_id,
            origin,
            label: String::new(),
        })
        .map_err(from_db)?;
    Ok(CreatedWallet {
        id,
        chain_key: chain,
        address,
    })
}

/// Stores an EVM key and its wallet (EIP-55 address) in the pool.
pub(super) fn store_evm(
    vault: &mut AppVault,
    database: &Database,
    key: EvmKey,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let address = EvmAddress::from_public_key(&key.public_key()).to_string();
    let secret_id = vault.put_evm_key(key).map_err(from_vault)?;
    store(database, secret_id, ChainKey::Evm, address, origin)
}

/// Stores a Bitcoin key and its wallet (P2WPKH address) in the pool.
pub(super) fn store_bitcoin(
    vault: &mut AppVault,
    database: &Database,
    key: BitcoinKey,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let address = BitcoinAddress::from_key_hash(&key.key_hash()).to_string();
    let secret_id = vault.put_bitcoin_key(key).map_err(from_vault)?;
    store(database, secret_id, ChainKey::Bitcoin, address, origin)
}

/// Stores a Solana key and its wallet (the base58 of its public key) in the pool.
pub(super) fn store_solana(
    vault: &mut AppVault,
    database: &Database,
    key: SolanaKey,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let address = SolanaAddress::from_public_key(&key.public_key()).to_string();
    let secret_id = vault.put_solana_key(key).map_err(from_vault)?;
    store(database, secret_id, ChainKey::Solana, address, origin)
}

/// Stores a Cosmos key and its wallet (the account address of its key hash) in the pool.
pub(super) fn store_cosmos(
    vault: &mut AppVault,
    database: &Database,
    key: CosmosKey,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let address = CosmosAddress::from_key_hash(&key.key_hash()).to_string();
    let secret_id = vault.put_cosmos_key(key).map_err(from_vault)?;
    store(database, secret_id, ChainKey::Cosmos, address, origin)
}

/// Stores a TON key and its wallet (the non-bounceable address of its W5R1 contract) in the pool.
pub(super) fn store_ton(
    vault: &mut AppVault,
    database: &Database,
    key: TonKey,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let address = TonAddress::of_wallet(&key.public_key()).to_string();
    let secret_id = vault.put_ton_key(key).map_err(from_vault)?;
    store(database, secret_id, ChainKey::Ton, address, origin)
}

/// Stores a Sui key and its wallet (the address of its Ed25519 account) in the pool.
pub(super) fn store_sui(
    vault: &mut AppVault,
    database: &Database,
    key: SuiKey,
    origin: WalletOrigin,
) -> Result<CreatedWallet, WalletError> {
    let address = SuiAddress::from_public_key(&key.public_key()).to_string();
    let secret_id = vault.put_sui_key(key).map_err(from_vault)?;
    store(database, secret_id, ChainKey::Sui, address, origin)
}

/// One new key of the network, stored with its wallet in the pool (inside the caller's transaction).
pub(super) fn generate_one(
    vault: &mut AppVault,
    database: &Database,
    chain: ChainKey,
) -> Result<CreatedWallet, WalletError> {
    let origin = WalletOrigin::Generated;
    match chain {
        ChainKey::Evm => store_evm(
            vault,
            database,
            EvmKey::generate().map_err(from_vault)?,
            origin,
        ),
        ChainKey::Bitcoin => {
            let key = BitcoinKey::generate().map_err(from_vault)?;
            store_bitcoin(vault, database, key, origin)
        }
        ChainKey::Solana => {
            let key = SolanaKey::generate().map_err(from_vault)?;
            store_solana(vault, database, key, origin)
        }
        ChainKey::Cosmos => {
            let key = CosmosKey::generate().map_err(from_vault)?;
            store_cosmos(vault, database, key, origin)
        }
        ChainKey::Ton => {
            let key = TonKey::generate().map_err(from_vault)?;
            store_ton(vault, database, key, origin)
        }
        ChainKey::Sui => {
            let key = SuiKey::generate().map_err(from_vault)?;
            store_sui(vault, database, key, origin)
        }
    }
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
        &format!("chain={}; count={}", request.chain.stored(), created.len()),
    )?;
    batch.commit().map_err(from_db)?;
    Ok(created)
}

/// Imports key lines (EVM, Bitcoin WIF since N03, Solana keypairs since N04, TON secret keys since N05, `cosmos:`
/// lines since N06, Sui keys since N07) without progress or cancel (N01, ADR 0036); the file import of W04 runs the same code.
pub fn import_evm_lines_with(
    vault: &mut AppVault,
    lines: &[&str],
) -> Result<ImportReport, WalletError> {
    super::import::import_lines_with(vault, lines, &AtomicBool::new(false), &mut |_, _| ())
}
