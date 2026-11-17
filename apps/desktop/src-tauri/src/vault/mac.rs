//! HMAC with exchange secrets (T00f, ADR 0028). The secret is decrypted and used here and nowhere else;
//! only the signature (public) leaves the vault.
//!
//! An exchange record (`SecretKind::ExchangeApiSecret`) holds the HMAC secret and, for exchanges that need one
//! (OKX), the passphrase: `1 · u16 length · secret · 0|1 · [u16 length · passphrase]` (big-endian lengths).
//! One record per exchange account fits `exchange_accounts.secret_id` (ADR 0026, 0028).

use hmac::{Hmac, KeyInit, Mac};
use sha2::Sha256;
use zeroize::Zeroizing;

use super::secret::SecretBytes;

const FORMAT: u8 = 1;

/// HMAC-SHA256 of `message` under `key`. Visible inside the vault only.
pub(in crate::vault) fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    let mut mac =
        <Hmac<Sha256> as KeyInit>::new_from_slice(key).expect("HMAC takes a key of any length");
    mac.update(message);
    mac.finalize().into_bytes().into()
}

/// The decrypted content of an exchange record.
pub(in crate::vault) struct ExchangeCredentials {
    pub secret: SecretBytes,
    pub passphrase: Option<SecretBytes>,
}

fn push_part(out: &mut Vec<u8>, part: &[u8]) {
    let length = u16::try_from(part.len()).expect("an exchange credential is shorter than 64 KiB");
    out.extend_from_slice(&length.to_be_bytes());
    out.extend_from_slice(part);
}

pub(in crate::vault) fn pack_credentials(
    secret: &SecretBytes,
    passphrase: Option<&SecretBytes>,
) -> SecretBytes {
    let mut out = Zeroizing::new(vec![FORMAT]);
    push_part(&mut out, secret.expose());
    match passphrase {
        Some(passphrase) => {
            out.push(1);
            push_part(&mut out, passphrase.expose());
        }
        None => out.push(0),
    }
    SecretBytes::new(std::mem::take(&mut *out))
}

/// Takes one length-prefixed part from the front of `bytes`.
fn take_part<'a>(bytes: &mut &'a [u8]) -> Option<&'a [u8]> {
    let (length, rest) = bytes.split_first_chunk::<2>()?;
    let length = usize::from(u16::from_be_bytes(*length));
    let (part, rest) = rest.split_at_checked(length)?;
    *bytes = rest;
    Some(part)
}

pub(in crate::vault) fn unpack_credentials(bytes: &[u8]) -> Option<ExchangeCredentials> {
    let (&format, mut rest) = bytes.split_first()?;
    if format != FORMAT {
        return None;
    }
    let secret = SecretBytes::new(take_part(&mut rest)?.to_vec());
    let (&flag, mut rest) = rest.split_first()?;
    let passphrase = match flag {
        0 => None,
        1 => Some(SecretBytes::new(take_part(&mut rest)?.to_vec())),
        _ => return None,
    };
    rest.is_empty()
        .then_some(ExchangeCredentials { secret, passphrase })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|byte| format!("{byte:02x}")).collect()
    }

    // RFC 4231, test cases 1, 2 and 6 (HMAC-SHA-256).
    #[test]
    fn hmac_sha256_matches_rfc_4231() {
        assert_eq!(
            hex(&hmac_sha256(&[0x0b; 20], b"Hi There")),
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        );
        assert_eq!(
            hex(&hmac_sha256(b"Jefe", b"what do ya want for nothing?")),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
        assert_eq!(
            hex(&hmac_sha256(
                &[0xaa; 131],
                b"Test Using Larger Than Block-Size Key - Hash Key First"
            )),
            "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54"
        );
    }
}
