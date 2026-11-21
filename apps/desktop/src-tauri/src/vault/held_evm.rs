//! EVM keys held for a run (RN01a, Q26 option A, ADR 0051). When a run is allowed, the vault decrypts the keys of
//! its wallets into an object that can only sign a 32-byte hash. The object lives in the run, not in the session:
//! locking the vault does not touch it, and dropping it (the run ends) wipes every key.

use std::collections::BTreeMap;
use std::fmt;

use k256::ecdsa::SigningKey;

use super::evm::EvmKey;
use super::{Clock, EvmSignature, SecretId, SecretKind, SecretStore, Vault, VaultError};

/// The keys of one run. No `Clone`, nothing of a key in `Debug`; each key wipes itself on drop.
pub struct HeldEvmKeys(BTreeMap<SecretId, EvmKey>);

impl fmt::Debug for HeldEvmKeys {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "HeldEvmKeys({} keys, <redacted>)", self.0.len())
    }
}

impl HeldEvmKeys {
    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    /// A recoverable signature of `hash` (RFC 6979, low `s`) by the held key `id`.
    pub fn sign_prehash(&self, id: SecretId, hash: &[u8; 32]) -> Result<EvmSignature, VaultError> {
        let key = self.0.get(&id).ok_or(VaultError::UnknownSecret)?;
        let signing = SigningKey::from_slice(key.bytes()).map_err(|_| VaultError::Corrupt)?;
        let (signature, recovery) = signing.sign_prehash_recoverable(hash);
        let (r, s) = signature.split_bytes();
        Ok(EvmSignature {
            r: r.into(),
            s: s.into(),
            y_parity: u8::from(recovery.is_y_odd()),
        })
    }
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Decrypts the EVM keys `ids` for a run; every id must be a stored private key. Needs an unlocked vault.
    pub fn hold_evm_keys(&mut self, ids: &[SecretId]) -> Result<HeldEvmKeys, VaultError> {
        self.require_unlocked()?;
        let mut keys = BTreeMap::new();
        for id in ids {
            let plain = self.open_record(*id, SecretKind::PrivateKey)?;
            keys.insert(*id, EvmKey::from_record(&plain)?);
        }
        Ok(HeldEvmKeys(keys))
    }
}
