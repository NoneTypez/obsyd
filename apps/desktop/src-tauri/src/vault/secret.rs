//! Secret-carrying types. They never print their content, never serialize and are wiped on drop.

use std::fmt;

use subtle::ConstantTimeEq;
use zeroize::{Zeroize, Zeroizing};

/// Identifier of a stored secret. `u32` because the interface bindings cannot carry 64-bit integers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct SecretId(pub u32);

/// What a secret is (`secrets.kind`, [[0009]]): class 1 are the keys that control funds,
/// class 2 give access to accounts, class 3 are data-source keys.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretKind {
    PrivateKey,
    Seed,
    ExchangeApiSecret,
    AccountPassword,
    ProxyPassword,
    ServiceApiKey,
}

impl SecretKind {
    /// One byte that is bound into the authenticated data of the record.
    pub fn code(self) -> u8 {
        match self {
            Self::PrivateKey => 1,
            Self::Seed => 2,
            Self::ExchangeApiSecret => 3,
            Self::AccountPassword => 4,
            Self::ProxyPassword => 5,
            Self::ServiceApiKey => 6,
        }
    }

    pub fn from_code(code: u8) -> Option<Self> {
        [
            Self::PrivateKey,
            Self::Seed,
            Self::ExchangeApiSecret,
            Self::AccountPassword,
            Self::ProxyPassword,
            Self::ServiceApiKey,
        ]
        .into_iter()
        .find(|kind| kind.code() == code)
    }
}

/// Secret bytes (a key, a seed phrase, a password). No `Clone`, no `PartialEq`, no `Serialize`.
pub struct SecretBytes(Zeroizing<Vec<u8>>);

impl SecretBytes {
    pub fn new(bytes: Vec<u8>) -> Self {
        Self(Zeroizing::new(bytes))
    }

    pub fn expose(&self) -> &[u8] {
        &self.0
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

impl fmt::Debug for SecretBytes {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SecretBytes(<redacted>)")
    }
}

/// A master password as typed by the user, wiped on drop.
pub struct PasswordInput(Zeroizing<String>);

impl PasswordInput {
    /// Takes the string by value, so there is no second copy that stays behind.
    pub fn new(text: String) -> Self {
        Self(Zeroizing::new(text))
    }

    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for PasswordInput {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("PasswordInput(<redacted>)")
    }
}

/// The 32-byte data key and the keys derived from a password. Its wiping is counted in tests.
pub struct KeyBytes(pub [u8; 32]);

impl Zeroize for KeyBytes {
    fn zeroize(&mut self) {
        self.0.zeroize();
        #[cfg(test)]
        probe::count_wipe();
    }
}

impl fmt::Debug for KeyBytes {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("KeyBytes(<redacted>)")
    }
}

/// A key that is wiped when it goes out of scope.
pub type Key = Zeroizing<KeyBytes>;

/// Compares two secrets in constant time (for equal lengths; a length mismatch is not secret).
pub fn ct_eq(left: &[u8], right: &[u8]) -> bool {
    left.ct_eq(right).into()
}

#[cfg(test)]
pub mod probe {
    use std::cell::Cell;

    thread_local! {
        static WIPES: Cell<usize> = const { Cell::new(0) };
    }

    pub fn count_wipe() {
        WIPES.with(|wipes| wipes.set(wipes.get() + 1));
    }

    pub fn wipes() -> usize {
        WIPES.with(Cell::get)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_debug_of_secret_types_names_no_content() {
        let secret = SecretBytes::new(b"fictional-secret-0001".to_vec());
        let password = PasswordInput::new("fictional-password-0001".to_owned());
        let key = KeyBytes([0xAB; 32]);
        for shown in [
            format!("{secret:?}"),
            format!("{secret:#?}"),
            format!("{password:?}"),
            format!("{password:#?}"),
            format!("{key:?}"),
        ] {
            assert!(!shown.contains("fictional"), "{shown}");
            assert!(!shown.contains("171"), "{shown}");
            assert!(shown.contains("redacted"), "{shown}");
        }
    }

    #[test]
    fn dropping_a_key_wipes_it_exactly_once() {
        let before = probe::wipes();
        let key: Key = Zeroizing::new(KeyBytes([7; 32]));
        assert_eq!(probe::wipes(), before);
        drop(key);
        assert_eq!(probe::wipes(), before + 1);
    }

    #[test]
    fn zeroize_clears_the_bytes_of_a_key() {
        let mut key = KeyBytes([9; 32]);
        key.zeroize();
        assert_eq!(key.0, [0; 32]);
    }

    #[test]
    fn secret_bytes_and_passwords_are_wiped_on_drop() {
        // `Zeroizing` calls `zeroize` on drop; the counter type proves the wrapper does it.
        struct Counted(Vec<u8>);
        impl Zeroize for Counted {
            fn zeroize(&mut self) {
                self.0.zeroize();
                probe::count_wipe();
            }
        }
        let before = probe::wipes();
        drop(Zeroizing::new(Counted(b"fictional".to_vec())));
        assert_eq!(probe::wipes(), before + 1);
        let secret = SecretBytes::new(vec![1, 2, 3]);
        assert_eq!((secret.len(), secret.is_empty()), (3, false));
        assert_eq!(PasswordInput::new("fictional".into()).expose(), "fictional");
    }

    #[test]
    fn ct_eq_tells_equal_different_and_unequal_length_secrets_apart() {
        assert!(ct_eq(b"same", b"same"));
        assert!(!ct_eq(b"same", b"sama"));
        assert!(!ct_eq(b"same", b"same-longer"));
        assert!(ct_eq(b"", b""));
    }

    #[test]
    fn kinds_round_trip_through_their_code_and_unknown_codes_are_refused() {
        for code in 1..=6 {
            assert_eq!(
                SecretKind::from_code(code).map(SecretKind::code),
                Some(code)
            );
        }
        assert_eq!(SecretKind::from_code(0), None);
        assert_eq!(SecretKind::from_code(7), None);
    }
}
