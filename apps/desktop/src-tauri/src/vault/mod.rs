//! The only module that decrypts secrets and the only one that sees them (K01). Other modules get them through its API.

mod backup;
pub mod base58;
mod bech32_codec;
mod bitcoin;
mod cipher;
mod clock;
mod cosmos;
mod dbkey;
mod envelope;
mod error;
mod evm;
mod exchange;
mod export;
mod held_evm;
mod kdf;
mod mac;
mod recovery;
mod recovery_key;
mod secret;
mod session;
mod solana;
mod store;
mod sui;
mod ton;
mod ton_cell;
mod wipe;

use std::fmt;

use zeroize::Zeroizing;

pub use backup::{BackupFile, RestoreMode, RestoreReport, RestoreStep};
pub use bitcoin::{BitcoinKey, BitcoinKeyHash, BitcoinKeyRefusal, BitcoinPublicKey};
pub use cipher::Sealed;
pub use clock::{Clock, ManualClock, SystemClock};
pub use cosmos::{COSMOS_LINE_PREFIX, CosmosKey, CosmosKeyHash, CosmosKeyRefusal, CosmosPublicKey};
pub use dbkey::DbKey;
pub use envelope::{KeyEnvelope, KeySet};
pub use error::VaultError;
pub use evm::{EvmKey, EvmKeyRefusal, EvmPublicKey, EvmSignature};
pub use export::{ExportPart, ExportPass};
pub use held_evm::HeldEvmKeys;
pub use kdf::{KdfParams, KdfPolicy};
pub use mac::sha512;
pub use recovery_key::{RecoveryKey, RecoveryKeyInput};
pub use secret::{PasswordInput, SecretBytes, SecretId, SecretKind, ct_eq};
pub use session::{
    AutoLockMinutes, KEY_REVEAL_VISIBLE_MS, REVEAL_VISIBLE_MS, VaultEvent, VaultState,
};
pub use solana::{SolanaKey, SolanaKeyRefusal, SolanaPublicKey};
pub use store::{EncryptedRecord, MemoryStore, OpenMode, SecretStore};
pub use sui::{SuiAccount, SuiKey, SuiKeyRefusal, SuiPublicKey};
pub use ton::{TonKey, TonKeyRefusal, TonPublicKey};

use envelope::Slot;
use session::{ActiveReveal, Session};

/// Sixteen random bytes from the system generator, for identifiers (the database builds UUIDs from them).
pub fn random_id_bytes() -> [u8; 16] {
    cipher::random_salt()
}

/// A revealed secret and how long the interface may show it.
pub struct Revealed {
    pub value: SecretBytes,
    pub hide_after_ms: u32,
}

/// A revealed secret in the form the screen shows (a wallet key as hex); the text is wiped on drop.
pub struct RevealedText {
    pub value: Zeroizing<String>,
    pub hide_after_ms: u32,
}

impl fmt::Debug for RevealedText {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("RevealedText")
            .field("value", &"<redacted>")
            .field("hide_after_ms", &self.hide_after_ms)
            .finish()
    }
}

impl fmt::Debug for Revealed {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Revealed")
            .field("value", &"<redacted>")
            .field("hide_after_ms", &self.hide_after_ms)
            .finish()
    }
}

/// The vault: the master password, the data key and the encrypted secrets.
pub struct Vault<S: SecretStore, C: Clock> {
    store: S,
    clock: C,
    policy: KdfPolicy,
    auto_lock: AutoLockMinutes,
    session: Option<Session>,
    reveals: Vec<ActiveReveal>,
    events: Vec<VaultEvent>,
}

impl<S: SecretStore, C: Clock> fmt::Debug for Vault<S, C> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Vault")
            .field("unlocked", &self.session.is_some())
            .field("auto_lock", &self.auto_lock)
            .field("active_reveals", &self.reveals.len())
            .finish_non_exhaustive()
    }
}

/// The authenticated data of a record: version, id and kind, so a record cannot be moved to another row.
fn record_aad(id: SecretId, kind: SecretKind) -> Vec<u8> {
    let mut data = b"obsyd/secret/v1".to_vec();
    data.extend_from_slice(&id.0.to_be_bytes());
    data.push(kind.code());
    data
}

/// The rules of the reference screen: at least 12 characters, letters and digits.
fn check_password_policy(password: &PasswordInput) -> Result<(), VaultError> {
    let text = password.expose();
    if text.chars().count() < 12 {
        return Err(VaultError::PasswordTooShort);
    }
    if !(text.chars().any(char::is_alphabetic) && text.chars().any(char::is_numeric)) {
        return Err(VaultError::PasswordNeedsLettersAndDigits);
    }
    Ok(())
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    pub fn new(store: S, clock: C, policy: KdfPolicy) -> Self {
        Self {
            store,
            clock,
            policy,
            auto_lock: AutoLockMinutes::default(),
            session: None,
            reveals: Vec::new(),
            events: Vec::new(),
        }
    }

    pub fn into_store(self) -> S {
        self.store
    }

    pub fn store_mut(&mut self) -> &mut S {
        &mut self.store
    }

    pub fn auto_lock(&self) -> AutoLockMinutes {
        self.auto_lock
    }

    pub fn status(&mut self) -> Result<VaultState, VaultError> {
        self.expire_if_due();
        if self.session.is_some() {
            return Ok(VaultState::Unlocked);
        }
        Ok(match self.store.load_keys()? {
            Some(_) => VaultState::Locked,
            None => VaultState::Uninitialized,
        })
    }

    /// Creates the vault: a random data key wrapped by the password. The vault is open afterwards.
    pub fn create(&mut self, password: &PasswordInput) -> Result<(), VaultError> {
        self.create_vault(password, false).map(|_| ())
    }

    pub fn unlock(&mut self, password: &PasswordInput) -> Result<(), VaultError> {
        self.expire_if_due();
        if self.session.is_some() {
            return Err(VaultError::AlreadyUnlocked);
        }
        let keys = self.store.load_keys()?.ok_or(VaultError::NotInitialized)?;
        let data_key = keys.password.unwrap(
            Slot::Password,
            password.expose().as_bytes(),
            &self.policy.floor,
        )?;
        self.store
            .open(&dbkey::derive(&data_key)?, OpenMode::Existing)?;
        self.open_session(data_key);
        Ok(())
    }

    /// Drops the data key (it is wiped) and hides every revealed secret.
    pub fn lock(&mut self) {
        let was_open = self.session.take().is_some();
        self.store.close();
        for reveal in self.reveals.drain(..) {
            self.events.push(VaultEvent::RevealExpired(reveal.id));
        }
        if was_open {
            self.events
                .push(VaultEvent::StateChanged(VaultState::Locked));
        }
    }

    /// The user is active: restarts the idle timer.
    pub fn touch(&mut self) -> Result<(), VaultError> {
        self.require_unlocked()?;
        self.mark_active();
        Ok(())
    }

    pub fn set_auto_lock(&mut self, minutes: AutoLockMinutes) -> Result<(), VaultError> {
        self.require_unlocked()?;
        self.auto_lock = minutes;
        self.mark_active();
        Ok(())
    }

    /// Encrypts and stores a secret. The only way a secret gets in; no command does it in K01.
    pub fn put(&mut self, kind: SecretKind, value: SecretBytes) -> Result<SecretId, VaultError> {
        self.require_unlocked()?;
        let id = self.store.allocate_id()?;
        let data_key = self.data_key()?;
        let sealed = cipher::seal(data_key, &record_aad(id, kind), value.expose())?;
        self.store.put(EncryptedRecord { id, kind, sealed })?;
        self.mark_active();
        Ok(id)
    }

    /// Shows a secret. The password is asked again every time: it is checked by unwrapping the envelope
    /// and comparing the result with the live data key in constant time.
    pub fn reveal(
        &mut self,
        id: SecretId,
        password: &PasswordInput,
    ) -> Result<Revealed, VaultError> {
        self.require_unlocked()?;
        let record = self.store.get(id)?.ok_or(VaultError::UnknownSecret)?;
        self.confirm_password(password)?;
        let data_key = self.data_key()?;
        let value = cipher::decrypt(
            data_key,
            &record_aad(record.id, record.kind),
            &record.sealed,
        )?;
        let now = self.mark_active();
        let hide_after_ms = session::reveal_visible_ms(record.kind);
        self.reveals.push(ActiveReveal {
            id,
            until_ms: now + u64::from(hide_after_ms),
        });
        Ok(Revealed {
            value,
            hide_after_ms,
        })
    }

    /// Deletes a record for good (a deleted wallet, W05). The caller deletes what points to it first.
    pub fn delete_secret(&mut self, id: SecretId) -> Result<(), VaultError> {
        self.require_unlocked()?;
        if !self.store.delete(id)? {
            return Err(VaultError::UnknownSecret);
        }
        self.mark_active();
        Ok(())
    }

    /// Called about once a second: locks an idle vault, ends reveals that ran out, returns what happened.
    pub fn tick(&mut self) -> Vec<VaultEvent> {
        self.expire_if_due();
        let now = self.clock.now_ms();
        for reveal in std::mem::take(&mut self.reveals) {
            if now >= reveal.until_ms {
                self.events.push(VaultEvent::RevealExpired(reveal.id));
            } else {
                self.reveals.push(reveal);
            }
        }
        self.take_events()
    }

    pub fn take_events(&mut self) -> Vec<VaultEvent> {
        std::mem::take(&mut self.events)
    }

    /// Checks the master password against the open vault: unwraps the envelope and compares the result with the
    /// live data key in constant time. Used wherever a secret is shown or a new way in is made.
    fn confirm_password(&self, password: &PasswordInput) -> Result<KeySet, VaultError> {
        let keys = self.store.load_keys()?.ok_or(VaultError::NotInitialized)?;
        let candidate = keys.password.unwrap(
            Slot::Password,
            password.expose().as_bytes(),
            &self.policy.floor,
        )?;
        if ct_eq(&candidate.0, &self.data_key()?.0) {
            Ok(keys)
        } else {
            Err(VaultError::WrongPassword)
        }
    }

    /// Decrypts one record of the expected kind for an operation inside the vault (the value never leaves it).
    fn open_record(&mut self, id: SecretId, kind: SecretKind) -> Result<SecretBytes, VaultError> {
        self.require_unlocked()?;
        let record = self.store.get(id)?.ok_or(VaultError::UnknownSecret)?;
        if record.kind != kind {
            return Err(VaultError::WrongSecretKind);
        }
        let plain = cipher::decrypt(
            self.data_key()?,
            &record_aad(record.id, record.kind),
            &record.sealed,
        )?;
        self.mark_active();
        Ok(plain)
    }

    fn open_session(&mut self, data_key: secret::Key) {
        self.session = Some(Session {
            data_key,
            last_activity_ms: self.clock.now_ms(),
            held_recovery: None,
        });
        self.events
            .push(VaultEvent::StateChanged(VaultState::Unlocked));
    }

    fn expire_if_due(&mut self) {
        let now = self.clock.now_ms();
        let due = self
            .session
            .as_ref()
            .is_some_and(|session| session.is_expired(now, self.auto_lock));
        if due {
            self.lock();
        }
    }

    fn require_unlocked(&mut self) -> Result<(), VaultError> {
        self.expire_if_due();
        if self.session.is_some() {
            Ok(())
        } else {
            Err(VaultError::Locked)
        }
    }

    fn data_key(&self) -> Result<&secret::Key, VaultError> {
        self.session
            .as_ref()
            .map(|session| &session.data_key)
            .ok_or(VaultError::Locked)
    }

    /// Restarts the idle timer and returns the current time.
    fn mark_active(&mut self) -> u64 {
        let now = self.clock.now_ms();
        if let Some(session) = self.session.as_mut() {
            session.last_activity_ms = now;
        }
        now
    }
}

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_backup;
#[cfg(test)]
mod tests_bitcoin;
#[cfg(test)]
mod tests_cosmos;
#[cfg(test)]
mod tests_evm;
#[cfg(test)]
mod tests_evm_sign;
#[cfg(test)]
mod tests_exchange;
#[cfg(test)]
mod tests_export;
#[cfg(test)]
mod tests_held;
#[cfg(test)]
mod tests_recovery;
#[cfg(test)]
mod tests_restore_steps;
#[cfg(test)]
mod tests_solana;
#[cfg(test)]
mod tests_store;
#[cfg(test)]
mod tests_sui;
#[cfg(test)]
mod tests_ton;
#[cfg(test)]
mod tests_wallet_keys;
#[cfg(test)]
mod tests_wipe;
