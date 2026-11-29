//! The token of a profile account (PL07): Discord and GitHub keep a token (`ServiceApiKey`, P04). A plugin may send a
//! request with it to that service's own host; the sidecar that opens the connection gets the token for that one
//! request (a class 2 secret, ADR 0011), as `Zeroizing` text. The plugin never sees it. Every other service keeps a
//! password (`AccountPassword`): PL03 gives it to the sidecar to be typed into a page of the service's own host.

use zeroize::Zeroizing;

use super::{Clock, SecretId, SecretKind, SecretStore, Vault, VaultError};

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// The token of an account; a record of another kind is `WrongSecretKind`.
    pub fn account_token(&mut self, id: SecretId) -> Result<Zeroizing<String>, VaultError> {
        self.account_text(id, SecretKind::ServiceApiKey)
    }

    /// The password of an account (PL03); a record of another kind is `WrongSecretKind`.
    pub fn account_password(&mut self, id: SecretId) -> Result<Zeroizing<String>, VaultError> {
        self.account_text(id, SecretKind::AccountPassword)
    }

    fn account_text(
        &mut self,
        id: SecretId,
        kind: SecretKind,
    ) -> Result<Zeroizing<String>, VaultError> {
        let plain = self.open_record(id, kind)?;
        let text = std::str::from_utf8(plain.expose()).map_err(|_| VaultError::Corrupt)?;
        Ok(Zeroizing::new(text.to_owned()))
    }
}

#[cfg(test)]
#[path = "tests_account_token.rs"]
mod tests;
