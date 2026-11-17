//! Resetting the vault (ADR 0031): everything the store keeps is deleted, the state goes back to the first run.
//! Part of `impl Vault`, split out to keep the files short.

use super::{Clock, SecretStore, Vault, VaultError, VaultEvent, VaultState};

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Deletes the database and the key envelopes of a locked vault. An open vault is refused: this path is the
    /// way out for a person who cannot unlock. Repeating it, or calling it before any vault exists, is no error.
    pub fn wipe(&mut self) -> Result<(), VaultError> {
        self.expire_if_due();
        if self.session.is_some() {
            return Err(VaultError::AlreadyUnlocked);
        }
        // A damaged key file still has to be wiped: it counts as a vault that existed.
        let existed = self.store.load_keys().map_or(true, |keys| keys.is_some());
        self.store.close();
        self.store.wipe()?;
        if existed {
            self.events
                .push(VaultEvent::StateChanged(VaultState::Uninitialized));
        }
        Ok(())
    }
}
