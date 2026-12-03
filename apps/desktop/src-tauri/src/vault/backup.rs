//! The parts of a backup the vault deals with (ADR 0027): the envelope of the same data key under the backup
//! password, and the MAC that ties the database to that envelope. The file layout belongs to `db`.

use std::path::Path;

use blake2::Blake2bMac;
use blake2::digest::consts::U32;
use blake2::digest::{KeyInit, Mac};
use serde::Serialize;
use specta::Type;
use zeroize::Zeroizing;

use super::envelope::{KeyEnvelope, KeySet, Slot};
use super::error::VaultError;
use super::secret::{Key, PasswordInput, ct_eq};
use super::{Clock, OpenMode, SecretStore, Vault, check_password_policy, dbkey};

const KEY_LABEL: &[u8] = b"obsyd/backup-mac/v1";
const MESSAGE_LABEL: &[u8] = b"obsyd/backup/v1";

/// What a backup file holds: the envelope under the backup password, the MAC, and the snapshot of the database
/// (ciphertext only; it is encrypted with the database key derived from the data key).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackupFile {
    pub envelope: KeyEnvelope,
    pub mac: [u8; 32],
    pub database: Vec<u8>,
}

/// The counts the restore screen shows. Public data: no secret and no path.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RestoreReport {
    pub profiles: u32,
    pub wallets: u32,
    pub exchange_accounts: u32,
}

/// A point a restore has reached (ADR 0032). The interface turns them into a progress bar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RestoreStep {
    /// The backup file was read and has the right shape.
    FileRead,
    /// The backup password opened the envelope and the MAC matched: the slow key derivation is done.
    KeyOpened,
    /// The database of the backup is in place and the new key file is written.
    DatabaseInstalled,
    /// The restored vault is open.
    Opened,
}

/// What may happen to a vault that already lives in the place where a backup is restored.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RestoreMode {
    /// Only onto a clean install: an existing vault is refused.
    CleanInstall,
    /// The existing vault is replaced. The caller asks for it by name.
    ReplaceExisting,
}

/// The MAC key is derived from the data key, so only the owner of the data key can make or check a MAC.
fn mac_key(data_key: &Key) -> Result<Zeroizing<[u8; 32]>, VaultError> {
    let mut derive =
        Blake2bMac::<U32>::new_from_slice(&data_key.0).map_err(|_| VaultError::Crypto)?;
    derive.update(KEY_LABEL);
    let mut key = Zeroizing::new([0u8; 32]);
    key.copy_from_slice(&derive.finalize().into_bytes());
    Ok(key)
}

/// BLAKE2b-256 over the envelope, the length and the database.
pub(super) fn mac(
    data_key: &Key,
    envelope: &KeyEnvelope,
    database: &[u8],
) -> Result<[u8; 32], VaultError> {
    let key = mac_key(data_key)?;
    let mut state = Blake2bMac::<U32>::new_from_slice(&key[..]).map_err(|_| VaultError::Crypto)?;
    state.update(MESSAGE_LABEL);
    state.update(&[envelope.version]);
    for number in [
        envelope.params.memory_kib,
        envelope.params.iterations,
        envelope.params.lanes,
    ] {
        state.update(&number.to_be_bytes());
    }
    state.update(&envelope.salt);
    state.update(&envelope.wrapped.nonce);
    state.update(&envelope.wrapped.ciphertext);
    state.update(&(database.len() as u64).to_be_bytes());
    state.update(database);
    Ok(state.finalize().into_bytes().into())
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Checks the master password of the open vault, as the settings' export asks before it shows "Save as" (S05).
    pub fn check_password(&mut self, password: &PasswordInput) -> Result<(), VaultError> {
        self.require_unlocked()?;
        self.confirm_password(password)?;
        self.mark_active();
        Ok(())
    }

    /// Opens a backup's envelope and checks its MAC, installing nothing: the settings judge the file and its
    /// password while the vault is still open, so a refusal leaves it as it was (S05).
    pub fn check_backup(
        &mut self,
        path: &Path,
        password: &PasswordInput,
    ) -> Result<(), VaultError> {
        self.require_unlocked()?;
        let file = self.store.read_backup(path)?;
        self.unseal(&file, password).map(drop)
    }

    /// The data key of a backup: its password opens the envelope (a damaged envelope reads as a wrong password) and
    /// the MAC must match.
    fn unseal(&self, file: &BackupFile, password: &PasswordInput) -> Result<Key, VaultError> {
        let data_key = file
            .envelope
            .unwrap(
                Slot::Backup,
                password.expose().as_bytes(),
                &self.policy.floor,
            )
            .map_err(|error| match error {
                VaultError::WrongPassword => VaultError::WrongBackupPassword,
                other => other,
            })?;
        if !verify(&data_key, file)? {
            return Err(VaultError::BackupDamaged);
        }
        Ok(data_key)
    }

    /// Writes the vault to a backup file sealed with the master password, which the person types again (ADR 0101:
    /// the same password and the same key derivation guard `vault.keys` on this disk; a restore takes it as the
    /// master password, Q32).
    pub fn export_backup(
        &mut self,
        password: &PasswordInput,
        path: &Path,
    ) -> Result<(), VaultError> {
        self.require_unlocked()?;
        self.confirm_password(password)?;
        let envelope = KeyEnvelope::wrap(
            Slot::Backup,
            password.expose().as_bytes(),
            self.data_key()?,
            &self.policy.create,
        )?;
        let database = self.store.snapshot()?;
        let mac = mac(self.data_key()?, &envelope, &database)?;
        self.store.write_backup(
            path,
            &BackupFile {
                envelope,
                mac,
                database,
            },
        )?;
        self.mark_active();
        Ok(())
    }

    /// Restores a backup file into this installation: the vault ends up open, under `new_password`, with no
    /// recovery key (the old one is not carried over). Without `ReplaceExisting` a vault that exists is refused.
    /// An open vault is never replaced. A wrong password and a damaged envelope are both `WrongBackupPassword`.
    pub fn restore_backup(
        &mut self,
        path: &Path,
        backup_password: &PasswordInput,
        new_password: &PasswordInput,
        mode: RestoreMode,
    ) -> Result<RestoreReport, VaultError> {
        self.restore_backup_with_progress(path, backup_password, new_password, mode, &mut |_| ())
    }

    /// `restore_backup` that tells `progress` each step it reaches; a refusal stops the steps where it happened.
    pub fn restore_backup_with_progress(
        &mut self,
        path: &Path,
        backup_password: &PasswordInput,
        new_password: &PasswordInput,
        mode: RestoreMode,
        progress: &mut dyn FnMut(RestoreStep),
    ) -> Result<RestoreReport, VaultError> {
        self.expire_if_due();
        if self.session.is_some() {
            return Err(VaultError::AlreadyUnlocked);
        }
        if mode == RestoreMode::CleanInstall && self.store.load_keys()?.is_some() {
            return Err(VaultError::AlreadyInitialized);
        }
        check_password_policy(new_password)?;
        let file = self.store.read_backup(path)?;
        progress(RestoreStep::FileRead);
        let data_key = self.unseal(&file, backup_password)?;
        progress(RestoreStep::KeyOpened);
        let database_key = dbkey::derive(&data_key)?;
        // Everything that can fail on the cryptographic side is done before the first file is touched.
        let keys = KeySet {
            password: KeyEnvelope::wrap(
                Slot::Password,
                new_password.expose().as_bytes(),
                &data_key,
                &self.policy.create,
            )?,
            recovery: None,
        };
        let report = self
            .store
            .install_database(&file.database, &database_key, mode)?;
        self.store.save_keys(keys)?;
        progress(RestoreStep::DatabaseInstalled);
        self.store.open(&database_key, OpenMode::Existing)?;
        self.open_session(data_key);
        progress(RestoreStep::Opened);
        Ok(report)
    }
}

/// Checks a MAC in constant time.
pub(super) fn verify(data_key: &Key, file: &BackupFile) -> Result<bool, VaultError> {
    let expected = mac(data_key, &file.envelope, &file.database)?;
    Ok(ct_eq(&expected, &file.mac))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::Sealed;
    use crate::vault::kdf::KdfParams;
    use crate::vault::secret::KeyBytes;

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    fn data_key(byte: u8) -> Key {
        Zeroizing::new(KeyBytes([byte; 32]))
    }

    fn envelope() -> KeyEnvelope {
        KeyEnvelope {
            version: 1,
            params: KdfParams {
                memory_kib: 64,
                iterations: 1,
                lanes: 1,
            },
            salt: [3; 16],
            wrapped: Sealed {
                nonce: [4; 12],
                ciphertext: vec![5; 48],
            },
        }
    }

    const DATABASE: &[u8] = b"fictional database bytes";

    fn file(key: &Key) -> BackupFile {
        BackupFile {
            envelope: envelope(),
            mac: mac(key, &envelope(), DATABASE).expect("mac"),
            database: DATABASE.to_vec(),
        }
    }

    #[test]
    fn the_mac_matches_an_independent_blake2b_vector() {
        // Python: mac_key = blake2b(b"obsyd/backup-mac/v1", digest_size=32, key=bytes([0x42] * 32)); then
        // blake2b(b"obsyd/backup/v1" + version + params + salt + nonce + ciphertext + len(db) as u64 + db,
        //         digest_size=32, key=mac_key)
        let made = mac(&data_key(0x42), &envelope(), DATABASE).expect("mac");
        assert_eq!(
            hex(&made),
            "8f03b79c780fc05ec7125c315782e4273e17da2329a575bcd694b359dc773324"
        );
    }

    #[test]
    fn a_good_file_verifies_and_every_change_breaks_it() {
        let key = data_key(0x42);
        let good = file(&key);
        assert_eq!(verify(&key, &good), Ok(true));

        let mut database = good.clone();
        database.database[3] ^= 1;
        let mut truncated = good.clone();
        truncated.database.pop();
        let mut extended = good.clone();
        extended.database.push(0);
        let mut other_envelope = good.clone();
        other_envelope.envelope.salt = [9; 16];
        let mut other_params = good.clone();
        other_params.envelope.params.iterations = 2;
        let mut other_tag = good.clone();
        other_tag.mac[0] ^= 1;
        for changed in [
            database,
            truncated,
            extended,
            other_envelope,
            other_params,
            other_tag,
        ] {
            assert_eq!(verify(&key, &changed), Ok(false));
        }
        assert_eq!(
            verify(&data_key(0x43), &good),
            Ok(false),
            "another data key"
        );
    }
}
