//! Exchange signing as an operation of the vault (T00f, ADR 0028). The signer asks for a signature or, for an
//! exchange that sends it in clear (OKX), the passphrase; the HMAC secret itself never leaves this module.

use super::mac::{self, ExchangeCredentials};
use super::{Clock, SecretBytes, SecretId, SecretKind, SecretStore, Vault, VaultError};

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Stores the credentials of one exchange account in one record: the API key, the HMAC secret and an optional
    /// passphrase.
    pub fn put_exchange_credentials(
        &mut self,
        api_key: &str,
        secret: SecretBytes,
        passphrase: Option<SecretBytes>,
    ) -> Result<SecretId, VaultError> {
        let packed = mac::pack_credentials(api_key.as_bytes(), &secret, passphrase.as_ref());
        self.put(SecretKind::ExchangeApiSecret, packed)
    }

    /// HMAC-SHA256 of `message` with the exchange secret `id`. Only the signature leaves.
    pub fn exchange_mac(&mut self, id: SecretId, message: &[u8]) -> Result<[u8; 32], VaultError> {
        let credentials = self.exchange_credentials(id)?;
        Ok(mac::hmac_sha256(credentials.secret.expose(), message))
    }

    /// HMAC-SHA512 of `message` with the exchange secret `id` (Gate). Only the signature leaves.
    pub fn exchange_mac_sha512(
        &mut self,
        id: SecretId,
        message: &[u8],
    ) -> Result<[u8; 64], VaultError> {
        let credentials = self.exchange_credentials(id)?;
        Ok(mac::hmac_sha512(credentials.secret.expose(), message))
    }

    /// HMAC-SHA256 of the passphrase with the secret (KuCoin key version 2): the passphrase stays in the vault,
    /// only its signature leaves. `None` when the account has no passphrase.
    pub fn exchange_passphrase_mac(
        &mut self,
        id: SecretId,
    ) -> Result<Option<[u8; 32]>, VaultError> {
        let credentials = self.exchange_credentials(id)?;
        Ok(credentials
            .passphrase
            .map(|passphrase| mac::hmac_sha256(credentials.secret.expose(), passphrase.expose())))
    }

    /// The API key of the account: not a secret (it travels in clear), but kept with the secret so that it reaches
    /// neither the database text nor a log (E01, ADR 0059). A record without one (format 1) is `Corrupt`.
    pub fn exchange_api_key(&mut self, id: SecretId) -> Result<String, VaultError> {
        let key = self
            .exchange_credentials(id)?
            .api_key
            .ok_or(VaultError::Corrupt)?;
        String::from_utf8(key.expose().to_vec()).map_err(|_| VaultError::Corrupt)
    }

    /// Whether the record holds this API key (E02, Q73: one key is connected once). The comparison runs here, so
    /// the stored key does not leave the vault for it; it looks at every byte whatever the first difference.
    pub fn exchange_api_key_matches(
        &mut self,
        id: SecretId,
        api_key: &str,
    ) -> Result<bool, VaultError> {
        let credentials = self.exchange_credentials(id)?;
        let stored = credentials.api_key.ok_or(VaultError::Corrupt)?;
        let (stored, given) = (stored.expose(), api_key.as_bytes());
        let differ = stored
            .iter()
            .zip(given)
            .fold(0u8, |acc, (a, b)| acc | (a ^ b));
        Ok(stored.len() == given.len() && differ == 0)
    }

    /// The passphrase of the exchange account, for the signer to put into the signed request (ADR 0028, "A+").
    pub fn exchange_passphrase(&mut self, id: SecretId) -> Result<Option<SecretBytes>, VaultError> {
        Ok(self.exchange_credentials(id)?.passphrase)
    }

    fn exchange_credentials(&mut self, id: SecretId) -> Result<ExchangeCredentials, VaultError> {
        let plain = self.open_record(id, SecretKind::ExchangeApiSecret)?;
        mac::unpack_credentials(plain.expose()).ok_or(VaultError::Corrupt)
    }
}

#[cfg(test)]
#[path = "tests_exchange.rs"]
mod tests;
