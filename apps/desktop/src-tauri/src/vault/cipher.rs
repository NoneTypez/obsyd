//! ChaCha20-Poly1305 (RFC 8439). The only place that encrypts and decrypts.
//! `decrypt` is visible inside `vault` only: the architecture test and the compiler both enforce it.

use chacha20poly1305::aead::{Aead, Generate, Payload};
use chacha20poly1305::{ChaCha20Poly1305, Key as ChaChaKey, KeyInit, Nonce};

use super::error::VaultError;
use zeroize::Zeroizing;

use super::secret::{Key, KeyBytes, SecretBytes};

pub const NONCE_LEN: usize = 12;

/// A nonce and the ciphertext with its 16-byte tag at the end.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sealed {
    pub nonce: [u8; NONCE_LEN],
    pub ciphertext: Vec<u8>,
}

/// A fresh random 32-byte key from the system generator (the data key).
pub(super) fn random_key() -> Key {
    let drawn = ChaChaKey::generate();
    let mut bytes = [0u8; 32];
    bytes.copy_from_slice(drawn.as_slice());
    Zeroizing::new(KeyBytes(bytes))
}

/// A fresh random salt for the key derivation.
pub(super) fn random_salt() -> [u8; 16] {
    let drawn = random_key();
    let mut salt = [0u8; 16];
    salt.copy_from_slice(&drawn.0[..16]);
    salt
}

/// Encrypts with a fresh random nonce.
pub(super) fn seal(key: &Key, aad: &[u8], plaintext: &[u8]) -> Result<Sealed, VaultError> {
    let nonce = Nonce::generate();
    encrypt(key, nonce, aad, plaintext)
}

/// Encrypts with a given nonce. Only tests use it, for the RFC vector; real code always draws a random nonce.
#[cfg(test)]
pub(super) fn seal_with_nonce(
    key: &Key,
    nonce: [u8; NONCE_LEN],
    aad: &[u8],
    plaintext: &[u8],
) -> Result<Sealed, VaultError> {
    encrypt(key, Nonce::from(nonce), aad, plaintext)
}

fn encrypt(key: &Key, nonce: Nonce, aad: &[u8], plaintext: &[u8]) -> Result<Sealed, VaultError> {
    let cipher = ChaCha20Poly1305::new(&ChaChaKey::from(key.0));
    let ciphertext = cipher
        .encrypt(
            &nonce,
            Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| VaultError::Crypto)?;
    Ok(Sealed {
        nonce: nonce.into(),
        ciphertext,
    })
}

/// Decrypts and authenticates. A wrong key, a changed byte, a changed nonce or a changed AAD all give `Corrupt`.
pub(in crate::vault) fn decrypt(
    key: &Key,
    aad: &[u8],
    sealed: &Sealed,
) -> Result<SecretBytes, VaultError> {
    let cipher = ChaCha20Poly1305::new(&ChaChaKey::from(key.0));
    let plaintext = cipher
        .decrypt(
            &Nonce::from(sealed.nonce),
            Payload {
                msg: &sealed.ciphertext,
                aad,
            },
        )
        .map_err(|_| VaultError::Corrupt)?;
    Ok(SecretBytes::new(plaintext))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(byte: u8) -> Key {
        Zeroizing::new(KeyBytes([byte; 32]))
    }

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    // RFC 8439, section 2.8.2.
    const RFC_PLAINTEXT: &[u8] = b"Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.";
    const RFC_AAD: [u8; 12] = [
        0x50, 0x51, 0x52, 0x53, 0xc0, 0xc1, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7,
    ];
    const RFC_NONCE: [u8; 12] = [
        0x07, 0x00, 0x00, 0x00, 0x40, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47,
    ];
    const RFC_CIPHERTEXT: &str = "d31a8d34648e60db7b86afbc53ef7ec2a4aded51296e08fea9e2b5a736ee62d63dbea45e8ca9671282fafb69da92728b1a71de0a9e060b2905d6a5b67ecd3b3692ddbd7f2d778b8c9803aee328091b58fab324e4fad675945585808b4831d7bc3ff4def08e4b7a9de576d26586cec64b6116";
    const RFC_TAG: &str = "1ae10b594f09e26a7e902ecbd0600691";

    fn rfc_key() -> Key {
        let mut bytes = [0u8; 32];
        for (index, byte) in bytes.iter_mut().enumerate() {
            *byte = 0x80 + u8::try_from(index).expect("32 fits in u8");
        }
        Zeroizing::new(KeyBytes(bytes))
    }

    #[test]
    fn chacha20_poly1305_matches_the_rfc_8439_vector() {
        let sealed = seal_with_nonce(&rfc_key(), RFC_NONCE, &RFC_AAD, RFC_PLAINTEXT)
            .expect("the vector encrypts");
        assert_eq!(sealed.nonce, RFC_NONCE);
        assert_eq!(
            hex(&sealed.ciphertext),
            format!("{RFC_CIPHERTEXT}{RFC_TAG}")
        );
    }

    #[test]
    fn the_rfc_8439_vector_decrypts_back_to_the_plaintext() {
        let mut ciphertext = Vec::new();
        let text = format!("{RFC_CIPHERTEXT}{RFC_TAG}");
        for pair in text.as_bytes().chunks(2) {
            let digits = std::str::from_utf8(pair).expect("hex is ascii");
            ciphertext.push(u8::from_str_radix(digits, 16).expect("hex digit pair"));
        }
        let sealed = Sealed {
            nonce: RFC_NONCE,
            ciphertext,
        };
        let opened = decrypt(&rfc_key(), &RFC_AAD, &sealed).expect("the vector decrypts");
        assert_eq!(opened.expose(), RFC_PLAINTEXT);
    }

    #[test]
    fn seal_then_decrypt_returns_the_plaintext_and_uses_a_fresh_nonce_each_time() {
        let key = key(1);
        let first = seal(&key, b"aad", b"fictional-secret-0001").expect("seals");
        let second = seal(&key, b"aad", b"fictional-secret-0001").expect("seals");
        assert_ne!(first.nonce, second.nonce);
        assert_ne!(first.ciphertext, second.ciphertext);
        let opened = decrypt(&key, b"aad", &first).expect("opens");
        assert_eq!(opened.expose(), b"fictional-secret-0001");
        assert_eq!(first.ciphertext.len(), "fictional-secret-0001".len() + 16);
    }

    #[test]
    fn the_ciphertext_does_not_contain_the_plaintext() {
        let sealed = seal(&key(1), b"aad", b"fictional-secret-0001").expect("seals");
        let marker = b"fictional";
        assert!(!sealed.ciphertext.windows(marker.len()).any(|w| w == marker));
    }

    #[test]
    fn a_wrong_key_a_changed_tag_a_changed_byte_nonce_or_aad_are_all_refused() {
        let key = key(1);
        let sealed = seal(&key, b"aad", b"fictional-secret-0001").expect("seals");
        let refused = |result: Result<SecretBytes, VaultError>| {
            assert_eq!(result.map(|_| ()), Err(VaultError::Corrupt));
        };
        refused(decrypt(&self::key(2), b"aad", &sealed));
        refused(decrypt(&key, b"other", &sealed));
        let mut body = sealed.clone();
        body.ciphertext[0] ^= 1;
        refused(decrypt(&key, b"aad", &body));
        let mut tag = sealed.clone();
        let last = tag.ciphertext.len() - 1;
        tag.ciphertext[last] ^= 1;
        refused(decrypt(&key, b"aad", &tag));
        let mut nonce = sealed.clone();
        nonce.nonce[0] ^= 1;
        refused(decrypt(&key, b"aad", &nonce));
        let mut short = sealed;
        short.ciphertext.truncate(10);
        refused(decrypt(&key, b"aad", &short));
    }

    #[test]
    fn random_keys_and_salts_differ_between_draws() {
        assert_ne!(random_key().0, random_key().0);
        assert_ne!(random_salt(), random_salt());
        assert_ne!(random_key().0, [0; 32]);
    }
}
