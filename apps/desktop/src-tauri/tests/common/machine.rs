//! One installation of OBSYD for the backup tests: a folder, a vault and the repositories that share its
//! connection. Every value is fictional.

use std::fs;
use std::path::{Path, PathBuf};

use obsyd_core::db::{
    Database, ExchangeKind, Exchanges, NewDepositAddress, NewExchangeAccount, NewProfile,
    NewWallet, Paths, Profiles, SqliteStore, WalletOrigin, Wallets,
};
use obsyd_core::vault::{
    KdfParams, KdfPolicy, ManualClock, PasswordInput, RestoreMode, RestoreReport, SecretBytes,
    SecretId, SecretKind, Vault, VaultError,
};

use super::Scratch;

pub const PASSWORD: &str = "fictional-pass-1234";
/// A backup is sealed with the master password of its export (ADR 0101).
pub const BACKUP_PASSWORD: &str = PASSWORD;
pub const NEW_PASSWORD: &str = "fictional-fresh-9012";
pub const KEY_SECRET: &[u8] = b"fictional-private-key-0001";
pub const API_SECRET: &[u8] = b"fictional-exchange-secret-0001";
pub const LABEL: &str = "fictional-profile-label-0001";
pub const ADDRESS: &str = "fictional-address-0001";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

pub fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

/// One installation: the folder, the vault and the repositories that share its connection.
pub struct Machine {
    pub vault: Vault<SqliteStore, ManualClock>,
    pub profiles: Profiles,
    pub wallets: Wallets,
    pub exchanges: Exchanges,
    pub database: Database,
    pub paths: Paths,
}

pub fn machine(folder: &str, scratch: &Scratch) -> Machine {
    machine_with(folder, scratch, KdfPolicy::new(CHEAP, CHEAP))
}

/// The same installation under another key derivation policy (the production one for what the application reads).
pub fn machine_with(folder: &str, scratch: &Scratch, policy: KdfPolicy) -> Machine {
    let dir = scratch.file(folder);
    fs::create_dir_all(&dir).expect("creates the folder");
    let paths = Paths::in_dir(&dir);
    let store = SqliteStore::new(paths.clone());
    let database = store.database();
    Machine {
        profiles: Profiles::new(database.clone()),
        wallets: Wallets::new(database.clone()),
        exchanges: Exchanges::new(database.clone()),
        database,
        vault: Vault::new(store, ManualClock::new(1_000_000), policy),
        paths,
    }
}

/// A vault with a profile, a wallet with a private key and an exchange account with an API secret.
pub fn filled(scratch: &Scratch) -> (Machine, SecretId, SecretId) {
    filled_with(scratch, KdfPolicy::new(CHEAP, CHEAP))
}

pub fn filled_with(scratch: &Scratch, policy: KdfPolicy) -> (Machine, SecretId, SecretId) {
    let mut m = machine_with("old", scratch, policy);
    m.vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    let key_id = m
        .vault
        .put(
            SecretKind::PrivateKey,
            SecretBytes::new(KEY_SECRET.to_vec()),
        )
        .expect("stores a key");
    let api_id = m
        .vault
        .put(
            SecretKind::ExchangeApiSecret,
            SecretBytes::new(API_SECRET.to_vec()),
        )
        .expect("stores an API secret");
    let profile = m
        .profiles
        .create(NewProfile {
            label: LABEL.to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile");
    let wallet = m
        .wallets
        .insert(NewWallet {
            profile_id: Some(profile),
            chain_key: "alpha".to_owned(),
            address: ADDRESS.to_owned(),
            secret_id: key_id,
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("creates a wallet");
    let account = m
        .exchanges
        .add_account(NewExchangeAccount {
            exchange: "alpha".to_owned(),
            kind: ExchangeKind::Main,
            parent_id: None,
            label: "fictional-account".to_owned(),
            external_id: None,
            secret_id: Some(api_id),
            permissions: String::new(),
        })
        .expect("creates an account");
    m.exchanges
        .set_deposit_address(NewDepositAddress {
            wallet_id: wallet,
            exchange_account_id: account,
            network: "alpha".to_owned(),
            address: "fictional-deposit-0001".to_owned(),
            memo: None,
        })
        .expect("sets a deposit address");
    (m, key_id, api_id)
}

pub fn export(m: &mut Machine, scratch: &Scratch) -> PathBuf {
    let file = scratch.file("vault.obsyd");
    m.vault
        .export_backup(&password(PASSWORD), &file)
        .expect("exports");
    file
}

pub fn restore(m: &mut Machine, file: &Path) -> Result<RestoreReport, VaultError> {
    m.vault.restore_backup(
        file,
        &password(BACKUP_PASSWORD),
        &password(NEW_PASSWORD),
        RestoreMode::CleanInstall,
    )
}

pub fn folder_names(m: &Machine) -> Vec<String> {
    let dir = m.paths.keys.parent().expect("a folder");
    let mut names: Vec<String> = fs::read_dir(dir)
        .expect("lists")
        .map(|e| e.expect("entry").file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}
