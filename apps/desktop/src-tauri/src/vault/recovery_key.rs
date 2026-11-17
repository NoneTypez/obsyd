//! The recovery key `OBSYD-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX` (ADR 0027): 28 symbols of 5 bits, 140 random bits.
//! The alphabet has 32 symbols, without `0`, `O`, `1` and `I`. The key is handed out once and never stored.

use std::fmt;

use zeroize::Zeroizing;

use super::cipher;

const ALPHABET: &[u8; 32] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const SYMBOLS: usize = 28;
const GROUP: usize = 4;
const PREFIX: &str = "OBSYD";
/// 140 bits are 17 whole bytes and 4 bits: 18 bytes of entropy are read, the last 4 bits are left over.
const ENTROPY_BYTES: usize = 18;

/// A recovery key. No `Clone`, no `PartialEq`, no `Serialize`, nothing in `Debug`; the symbols are wiped on drop.
pub struct RecoveryKey(Zeroizing<[u8; SYMBOLS]>);

impl fmt::Debug for RecoveryKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RecoveryKey(<redacted>)")
    }
}

/// A recovery key as typed by the user (text, not yet checked), wiped on drop.
pub struct RecoveryKeyInput(Zeroizing<String>);

impl RecoveryKeyInput {
    /// Takes the string by value, so there is no second copy that stays behind.
    pub fn new(text: String) -> Self {
        Self(Zeroizing::new(text))
    }

    pub(super) fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for RecoveryKeyInput {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RecoveryKeyInput(<redacted>)")
    }
}

impl RecoveryKey {
    /// A fresh key from the system random generator.
    pub(super) fn generate() -> Self {
        let drawn = cipher::random_key();
        let mut entropy = Zeroizing::new([0u8; ENTROPY_BYTES]);
        entropy.copy_from_slice(&drawn.0[..ENTROPY_BYTES]);
        Self::from_entropy(&entropy)
    }

    /// The 140 bits, most significant bit first, five at a time. Public to the module for the test vector.
    fn from_entropy(entropy: &[u8; ENTROPY_BYTES]) -> Self {
        let mut symbols = Zeroizing::new([0u8; SYMBOLS]);
        for (index, symbol) in symbols.iter_mut().enumerate() {
            let at = index * 5;
            let (byte, skipped) = (at / 8, at % 8);
            let window = (u16::from(entropy[byte]) << 8) | u16::from(entropy[byte + 1]);
            *symbol = ALPHABET[usize::from((window >> (11 - skipped)) & 31)];
        }
        Self(symbols)
    }

    /// Reads what a person typed: case, spaces, dashes and the `OBSYD` prefix do not matter. Anything else that
    /// is not a key (wrong length, a symbol outside the alphabet) gives `None`, for the same refusal as a wrong key.
    pub fn parse(text: &str) -> Option<Self> {
        let mut typed = Zeroizing::new(String::with_capacity(SYMBOLS + PREFIX.len()));
        for character in text.chars() {
            if character.is_whitespace() || character == '-' {
                continue;
            }
            if !character.is_ascii() {
                return None;
            }
            typed.push(character.to_ascii_uppercase());
        }
        let symbols = typed.strip_prefix(PREFIX).unwrap_or(&typed).as_bytes();
        if symbols.len() != SYMBOLS || !symbols.iter().all(|symbol| ALPHABET.contains(symbol)) {
            return None;
        }
        let mut key = Zeroizing::new([0u8; SYMBOLS]);
        key.copy_from_slice(symbols);
        Some(Self(key))
    }

    /// The text the person saves: `OBSYD-` and seven groups of four.
    pub fn to_text(&self) -> Zeroizing<String> {
        let mut text = Zeroizing::new(String::with_capacity(6 + SYMBOLS + SYMBOLS / GROUP));
        text.push_str(PREFIX);
        for group in self.0.chunks(GROUP) {
            text.push('-');
            text.extend(group.iter().map(|&symbol| char::from(symbol)));
        }
        text
    }

    /// The bytes the key derivation takes as its "password": the 28 symbols without prefix and dashes.
    pub(super) fn wrapping_secret(&self) -> &[u8] {
        &self.0[..]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entropy_of(prefix: &[u8]) -> [u8; ENTROPY_BYTES] {
        let mut entropy = [0u8; ENTROPY_BYTES];
        entropy[..prefix.len()].copy_from_slice(prefix);
        entropy
    }

    #[test]
    fn the_alphabet_has_32_distinct_symbols_and_none_that_look_alike() {
        let mut seen = ALPHABET.to_vec();
        seen.sort_unstable();
        seen.dedup();
        assert_eq!(seen.len(), 32);
        for forbidden in b"01OI" {
            assert!(!ALPHABET.contains(forbidden), "{}", *forbidden as char);
        }
    }

    #[test]
    fn five_bits_per_symbol_most_significant_bit_first() {
        // 00000 00001 00010 00011 00100 00101 00110 00111 are the symbols 0..7, then zeros.
        let key = RecoveryKey::from_entropy(&entropy_of(&[0x00, 0x44, 0x32, 0x14, 0xC7]));
        assert_eq!(&**key.to_text(), "OBSYD-2345-6789-2222-2222-2222-2222-2222");
        let all_ones = RecoveryKey::from_entropy(&[0xFF; ENTROPY_BYTES]);
        assert_eq!(
            &**all_ones.to_text(),
            "OBSYD-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ"
        );
    }

    #[test]
    fn the_four_spare_bits_of_the_last_byte_change_nothing() {
        let mut entropy = [0u8; ENTROPY_BYTES];
        let plain = RecoveryKey::from_entropy(&entropy).to_text();
        entropy[ENTROPY_BYTES - 1] = 0x0F;
        assert_eq!(*RecoveryKey::from_entropy(&entropy).to_text(), *plain);
    }

    #[test]
    fn a_generated_key_has_the_shape_of_the_screen_and_is_never_the_same_twice() {
        let first = RecoveryKey::generate().to_text();
        let second = RecoveryKey::generate().to_text();
        assert_ne!(*first, *second);
        assert_eq!(first.len(), 6 + 7 * 4 + 6);
        let groups: Vec<&str> = first.split('-').collect();
        assert_eq!(groups.len(), 8);
        assert_eq!(groups[0], "OBSYD");
        for group in &groups[1..] {
            assert_eq!(group.len(), 4);
            assert!(group.bytes().all(|b| ALPHABET.contains(&b)), "{group}");
        }
    }

    #[test]
    fn the_text_reads_back_as_the_same_key() {
        let key = RecoveryKey::generate();
        let again = RecoveryKey::parse(&key.to_text()).expect("reads");
        assert_eq!(key.wrapping_secret(), again.wrapping_secret());
    }

    #[test]
    fn typing_habits_do_not_matter() {
        let key = RecoveryKey::from_entropy(&entropy_of(&[0x00, 0x44, 0x32, 0x14, 0xC7]));
        let expected = key.wrapping_secret().to_vec();
        for typed in [
            "OBSYD-2345-6789-2222-2222-2222-2222-2222",
            "obsyd-2345-6789-2222-2222-2222-2222-2222",
            "  OBSYD-2345-6789-2222-2222-2222-2222-2222\n",
            "2345-6789-2222-2222-2222-2222-2222",
            "OBSYD 2345 6789 2222 2222 2222 2222 2222",
            "OBSYD234567892222222222222222 2222",
            "2345678922222222222222222222",
        ] {
            let parsed = RecoveryKey::parse(typed).unwrap_or_else(|| panic!("refused {typed:?}"));
            assert_eq!(parsed.wrapping_secret(), expected.as_slice(), "{typed:?}");
        }
    }

    #[test]
    fn what_is_not_a_key_is_refused() {
        for typed in [
            "",
            "OBSYD",
            "OBSYD-2345-6789-2222-2222-2222-2222-222",
            "OBSYD-2345-6789-2222-2222-2222-2222-22222",
            "OBSYD-2345-6789-2222-2222-2222-2222-2220",
            "OBSYD-2345-6789-2222-2222-2222-2222-222O",
            "OBSYD-2345-6789-2222-2222-2222-2222-222I",
            "OBSYD-2345-6789-2222-2222-2222-2222-2221",
            "OBSYD-OBSYD-2345-6789-2222-2222-2222-2222-2222",
            "OBSYD-2345-6789-2222-2222-2222-2222-222é",
            "OBSYD-2345-6789-2222-2222-2222-2222-222\u{0}",
        ] {
            assert!(RecoveryKey::parse(typed).is_none(), "{typed:?}");
        }
    }

    #[test]
    fn the_key_never_prints_itself() {
        let key = RecoveryKey::generate();
        assert_eq!(format!("{key:?}"), "RecoveryKey(<redacted>)");
    }
}
