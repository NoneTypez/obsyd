//! The password of a proxy of a profile (P05, ADR 0072). Unlike keys and exchange secrets it has to leave the vault:
//! a proxy checks the login and password itself, in clear, so the sidecar that opens the connection gets it for one
//! check (a class 2 secret, ADR 0011). It leaves as `Zeroizing` text towards that call only.

use zeroize::Zeroizing;

use super::{Clock, SecretBytes, SecretId, SecretKind, SecretStore, Vault, VaultError};

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Stores the password of a proxy as its own record kind.
    pub fn put_proxy_password(&mut self, password: SecretBytes) -> Result<SecretId, VaultError> {
        self.put(SecretKind::ProxyPassword, password)
    }

    /// The password of a proxy, for one check; a record of another kind is `WrongSecretKind`.
    pub fn proxy_password(&mut self, id: SecretId) -> Result<Zeroizing<String>, VaultError> {
        let plain = self.open_record(id, SecretKind::ProxyPassword)?;
        let text = std::str::from_utf8(plain.expose()).map_err(|_| VaultError::Corrupt)?;
        Ok(Zeroizing::new(text.to_owned()))
    }
}

#[cfg(test)]
#[path = "tests_proxy.rs"]
mod tests;
