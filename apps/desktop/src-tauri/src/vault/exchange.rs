//! Exchange signing as an operation of the vault (T00f, ADR 0028). The signer asks for a signature or, for an
//! exchange that sends it in clear (OKX), the passphrase; the HMAC secret itself never leaves this module.

use super::mac::{self, ExchangeCredentials};
use super::{
    Clock, EncryptedRecord, SecretBytes, SecretId, SecretKind, SecretStore, Vault, VaultError,
    cipher, record_aad,
};

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Stores the credentials of one exchange account in one record: the HMAC secret and an optional passphrase.
    pub fn put_exchange_credentials(
        &mut self,
        secret: SecretBytes,
        passphrase: Option<SecretBytes>,
    ) -> Result<SecretId, VaultError> {
        let packed = mac::pack_credentials(&secret, passphrase.as_ref());
        self.put(SecretKind::ExchangeApiSecret, packed)
    }

    /// HMAC-SHA256 of `message` with the exchange secret `id`. Only the signature leaves.
    pub fn exchange_mac(&mut self, id: SecretId, message: &[u8]) -> Result<[u8; 32], VaultError> {
        let credentials = self.exchange_credentials(id)?;
        Ok(mac::hmac_sha256(credentials.secret.expose(), message))
    }

    /// The passphrase of the exchange account, for the signer to put into the signed request (ADR 0028, "A+").
    pub fn exchange_passphrase(&mut self, id: SecretId) -> Result<Option<SecretBytes>, VaultError> {
        Ok(self.exchange_credentials(id)?.passphrase)
    }

    fn exchange_credentials(&mut self, id: SecretId) -> Result<ExchangeCredentials, VaultError> {
        self.require_unlocked()?;
        let record: EncryptedRecord = self.store.get(id)?.ok_or(VaultError::UnknownSecret)?;
        if record.kind != SecretKind::ExchangeApiSecret {
            return Err(VaultError::WrongSecretKind);
        }
        let plain = cipher::decrypt(
            self.data_key()?,
            &record_aad(record.id, record.kind),
            &record.sealed,
        )?;
        self.mark_active();
        mac::unpack_credentials(plain.expose()).ok_or(VaultError::Corrupt)
    }
}
