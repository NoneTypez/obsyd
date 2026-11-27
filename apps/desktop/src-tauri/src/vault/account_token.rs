//! The token of a profile account (PL07): Discord and GitHub keep a token (`ServiceApiKey`, P04). A plugin may send a
//! request with it to that service's own host; the sidecar that opens the connection gets the token for that one
//! request (a class 2 secret, ADR 0011), as `Zeroizing` text. The plugin never sees it.

use zeroize::Zeroizing;

use super::{Clock, SecretId, SecretKind, SecretStore, Vault, VaultError};

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// The token of an account; a record of another kind is `WrongSecretKind`.
    pub fn account_token(&mut self, id: SecretId) -> Result<Zeroizing<String>, VaultError> {
        let plain = self.open_record(id, SecretKind::ServiceApiKey)?;
        let text = std::str::from_utf8(plain.expose()).map_err(|_| VaultError::Corrupt)?;
        Ok(Zeroizing::new(text.to_owned()))
    }
}

#[cfg(test)]
#[path = "tests_account_token.rs"]
mod tests;
