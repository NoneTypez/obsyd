//! The recovery key operations of the vault (ADR 0027): issuing a key, creating a vault with one, and opening
//! the vault with it. They are part of `impl Vault`, split out to keep the files short.

use super::envelope::Slot;
use super::{
    Clock, KeyEnvelope, KeySet, OpenMode, PasswordInput, RecoveryKey, RecoveryKeyInput,
    SecretStore, Vault, VaultError, check_password_policy, cipher, dbkey,
};

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Creates the vault with a recovery key from the start: both envelopes are written in one step.
    pub fn create_with_recovery_key(
        &mut self,
        password: &PasswordInput,
    ) -> Result<RecoveryKey, VaultError> {
        self.create_vault(password, true)?.ok_or(VaultError::Crypto)
    }

    /// The shared body of the two creating calls. The recovery key is made only when asked for.
    pub(super) fn create_vault(
        &mut self,
        password: &PasswordInput,
        with_recovery: bool,
    ) -> Result<Option<RecoveryKey>, VaultError> {
        if self.store.load_keys()?.is_some() {
            return Err(VaultError::AlreadyInitialized);
        }
        check_password_policy(password)?;
        let data_key = cipher::random_key();
        let create = self.policy.create;
        let password_envelope = KeyEnvelope::wrap(
            Slot::Password,
            password.expose().as_bytes(),
            &data_key,
            &create,
        )?;
        let key = with_recovery.then(RecoveryKey::generate);
        let recovery = key
            .as_ref()
            .map(|key| KeyEnvelope::wrap(Slot::Recovery, key.wrapping_secret(), &data_key, &create))
            .transpose()?;
        // The database comes first: an envelope without a database is a vault that cannot be used.
        self.store
            .open(&dbkey::derive(&data_key)?, OpenMode::Create)?;
        let keys = KeySet {
            password: password_envelope,
            recovery,
        };
        if let Err(error) = self.store.save_keys(keys) {
            self.store.close();
            return Err(error);
        }
        self.open_session(data_key);
        Ok(key)
    }

    /// Keeps the just-issued key in the session for the "Save to file" step (ADR 0030). The lock drops it.
    pub fn hold_recovery_key(&mut self, key: RecoveryKey) -> Result<(), VaultError> {
        self.require_unlocked()?;
        let session = self.session.as_mut().ok_or(VaultError::Locked)?;
        session.held_recovery = Some(key);
        Ok(())
    }

    /// The text of the held key, for the core to write into the file the person chose. Not activity: the auto-lock
    /// still counts from the last real action.
    pub(crate) fn held_recovery_key_text(
        &mut self,
    ) -> Result<zeroize::Zeroizing<String>, VaultError> {
        self.require_unlocked()?;
        let session = self.session.as_ref().ok_or(VaultError::Locked)?;
        session
            .held_recovery
            .as_ref()
            .map(RecoveryKey::to_text)
            .ok_or(VaultError::NoRecoveryKey)
    }

    /// Ends the step: the held key is wiped.
    pub fn forget_recovery_key(&mut self) {
        if let Some(session) = self.session.as_mut() {
            session.held_recovery = None;
        }
    }

    /// Issues a new recovery key; the old one stops working. Needs the master password again: without it,
    /// whoever sits at an open window could make a way into the vault that outlives the lock.
    pub fn recovery_key_issue(
        &mut self,
        password: &PasswordInput,
    ) -> Result<RecoveryKey, VaultError> {
        self.require_unlocked()?;
        let keys = self.confirm_password(password)?;
        let key = RecoveryKey::generate();
        let recovery = KeyEnvelope::wrap(
            Slot::Recovery,
            key.wrapping_secret(),
            self.data_key()?,
            &self.policy.create,
        )?;
        self.store.save_keys(KeySet {
            password: keys.password,
            recovery: Some(recovery),
        })?;
        self.mark_active();
        Ok(key)
    }

    /// Changes the master password of the open vault (S04, ADR 0100): the password envelope is wrapped again over
    /// the same data key and written with the recovery envelope unchanged, in one step. The database key comes from
    /// the data key, so the records stay as they are; only the way in changes. Needs the current password.
    pub fn change_password(
        &mut self,
        current: &PasswordInput,
        new: &PasswordInput,
    ) -> Result<(), VaultError> {
        self.require_unlocked()?;
        let keys = self.confirm_password(current)?;
        check_password_policy(new)?;
        let password = KeyEnvelope::wrap(
            Slot::Password,
            new.expose().as_bytes(),
            self.data_key()?,
            &self.policy.create,
        )?;
        self.store.save_keys(KeySet {
            password,
            recovery: keys.recovery,
        })?;
        self.mark_active();
        Ok(())
    }

    /// Opens the locked vault with the recovery key, sets a new master password and issues a new recovery key.
    /// Both new envelopes are written in one step; the old password and the used key stop working together.
    /// A typo, a foreign key and a damaged envelope are all `WrongRecoveryKey`.
    pub fn recover(
        &mut self,
        typed_key: &RecoveryKeyInput,
        new_password: &PasswordInput,
    ) -> Result<RecoveryKey, VaultError> {
        self.expire_if_due();
        if self.session.is_some() {
            return Err(VaultError::AlreadyUnlocked);
        }
        let keys = self.store.load_keys()?.ok_or(VaultError::NotInitialized)?;
        let recovery = keys.recovery.ok_or(VaultError::NoRecoveryKey)?;
        check_password_policy(new_password)?;
        let key = RecoveryKey::parse(typed_key.expose()).ok_or(VaultError::WrongRecoveryKey)?;
        let data_key = recovery
            .unwrap(Slot::Recovery, key.wrapping_secret(), &self.policy.floor)
            .map_err(|error| match error {
                VaultError::WrongPassword => VaultError::WrongRecoveryKey,
                other => other,
            })?;

        let next = RecoveryKey::generate();
        let create = self.policy.create;
        let replaced = KeySet {
            password: KeyEnvelope::wrap(
                Slot::Password,
                new_password.expose().as_bytes(),
                &data_key,
                &create,
            )?,
            recovery: Some(KeyEnvelope::wrap(
                Slot::Recovery,
                next.wrapping_secret(),
                &data_key,
                &create,
            )?),
        };
        self.store
            .open(&dbkey::derive(&data_key)?, OpenMode::Existing)?;
        if let Err(error) = self.store.save_keys(replaced) {
            self.store.close();
            return Err(error);
        }
        self.open_session(data_key);
        Ok(next)
    }
}

#[cfg(test)]
#[path = "tests_password.rs"]
mod tests_password;
