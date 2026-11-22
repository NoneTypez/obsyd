//! The export pass (O01, ADR 0033 item 6). A secret leaves the vault for a CSV file only through `export_secret`,
//! and that takes an `ExportPass`, which only `confirm_export` makes, after the master password again. The pass
//! lives for one command: it cannot be cloned, built outside the vault, serialized or printed with content.

use std::fmt;

use super::{
    Clock, EncryptedRecord, PasswordInput, SecretBytes, SecretId, SecretKind, SecretStore, Vault,
    VaultError, cipher, mac, record_aad,
};

pub struct ExportPass(());

impl fmt::Debug for ExportPass {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("ExportPass")
    }
}

/// What to take from a record: the whole value of one of the given kinds, or one part of an exchange record.
#[derive(Debug, Clone, Copy)]
pub enum ExportPart {
    Text(&'static [SecretKind]),
    ExchangeApiKey,
    ExchangeSecret,
    ExchangePassphrase,
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Checks the master password the same way a reveal does (envelope, constant-time comparison).
    pub fn confirm_export(&mut self, password: &PasswordInput) -> Result<ExportPass, VaultError> {
        self.require_unlocked()?;
        self.confirm_password(password)?;
        self.mark_active();
        Ok(ExportPass(()))
    }

    /// The value of secret `id` for the export file. `None` is an exchange record without a passphrase.
    pub fn export_secret(
        &mut self,
        _pass: &ExportPass,
        id: SecretId,
        part: ExportPart,
    ) -> Result<Option<SecretBytes>, VaultError> {
        self.require_unlocked()?;
        let record: EncryptedRecord = self.store.get(id)?.ok_or(VaultError::UnknownSecret)?;
        let accepted = match part {
            ExportPart::Text(kinds) => kinds.contains(&record.kind),
            ExportPart::ExchangeApiKey
            | ExportPart::ExchangeSecret
            | ExportPart::ExchangePassphrase => record.kind == SecretKind::ExchangeApiSecret,
        };
        if !accepted {
            return Err(VaultError::WrongSecretKind);
        }
        let plain = cipher::decrypt(
            self.data_key()?,
            &record_aad(record.id, record.kind),
            &record.sealed,
        )?;
        self.mark_active();
        match part {
            ExportPart::Text(_) => Ok(Some(plain)),
            _ => {
                let credentials =
                    mac::unpack_credentials(plain.expose()).ok_or(VaultError::Corrupt)?;
                Ok(match part {
                    ExportPart::ExchangeApiKey => credentials.api_key,
                    ExportPart::ExchangeSecret => Some(credentials.secret),
                    _ => credentials.passphrase,
                })
            }
        }
    }
}
