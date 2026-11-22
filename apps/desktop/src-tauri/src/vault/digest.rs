//! Hashes of public data. Not a secret operation: it lives in the vault because `sha2` belongs to the vault
//! (ADR 0028); the signer hashes the body of a Gate request with it (E01, ADR 0059).

use sha2::{Digest, Sha512};

/// SHA-512 of `data`.
pub fn sha512(data: &[u8]) -> [u8; 64] {
    Sha512::digest(data).into()
}
