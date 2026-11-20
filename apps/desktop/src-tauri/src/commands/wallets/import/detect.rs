//! The shape of one import line (W04, Q01, Q58, ADR 0045): which network a key line belongs to, judged by its
//! form alone. A key's validity is judged later by the network's own parser (`EvmKey::parse` for EVM); decoded
//! bytes are wiped as soon as the form is known.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use super::super::LineRefusal;

/// The networks whose key lines have a form of their own. Cosmos has none: its raw key is 64 hex, read as EVM (Q01).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyShape {
    Evm,
    Bitcoin,
    Solana,
    Sui,
    Ton,
}

const BASE58: &[u8] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BECH32: &str = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const SUI_PREFIX: &str = "suiprivkey1";
/// `suiprivkey1` and the bech32 of a flag byte and 32 key bytes with its checksum.
const SUI_LENGTH: usize = 70;
/// Base58 of 64 bytes, the longest base58 key form.
const BASE58_LONGEST: usize = 88;
/// The shortest word that looks like a key rather than like text.
const KEY_LIKE: usize = 32;

fn is_hex(text: &str) -> bool {
    text.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Base58 to bytes, or `None` for a character outside the alphabet.
fn base58(text: &str) -> Option<Zeroizing<Vec<u8>>> {
    let mut bytes = Zeroizing::new(Vec::<u8>::new());
    for c in text.bytes() {
        let mut carry = BASE58.iter().position(|a| *a == c)? as u32;
        for byte in bytes.iter_mut() {
            carry += u32::from(*byte) * 58;
            *byte = (carry & 0xff) as u8;
            carry >>= 8;
        }
        while carry > 0 {
            bytes.push((carry & 0xff) as u8);
            carry >>= 8;
        }
    }
    let zeros = text.bytes().take_while(|c| *c == b'1').count();
    bytes.extend(std::iter::repeat_n(0, zeros));
    bytes.reverse();
    Some(bytes)
}

/// Wallet import format: version 0x80 (mainnet) or 0xEF (testnet), 32 key bytes, an optional 0x01, a checksum.
fn is_wif(bytes: &[u8]) -> bool {
    let compressed = bytes.len() == 38 && bytes[33] == 1;
    if !(bytes.len() == 37 || compressed) || !matches!(bytes[0], 0x80 | 0xef) {
        return false;
    }
    let (payload, check) = bytes.split_at(bytes.len() - 4);
    Sha256::digest(Sha256::digest(payload))[..4] == *check
}

/// A `solana-keygen` file line: a JSON array of 64 numbers from 0 to 255.
fn is_keypair_array(line: &str) -> bool {
    let Some(inner) = line.strip_prefix('[').and_then(|l| l.strip_suffix(']')) else {
        return false;
    };
    let numbers: Vec<&str> = inner.split(',').map(str::trim).collect();
    numbers.len() == 64 && numbers.iter().all(|n| n.parse::<u8>().is_ok())
}

fn is_sui_bech32(line: &str) -> bool {
    line.len() == SUI_LENGTH
        && line
            .strip_prefix(SUI_PREFIX)
            .is_some_and(|data| data.chars().all(|c| BECH32.contains(c)))
}

/// The older `sui keytool` form: base64 of the scheme flag 0x00 (Ed25519) and 32 key bytes.
fn is_sui_base64(line: &str) -> bool {
    STANDARD
        .decode(line)
        .map(Zeroizing::new)
        .is_ok_and(|bytes| bytes.len() == 33 && bytes[0] == 0)
}

fn hex_shape(line: &str) -> Option<KeyShape> {
    let digits = line.strip_prefix("0x").unwrap_or(line);
    match digits.len() {
        64 if is_hex(digits) => Some(KeyShape::Evm),
        128 if is_hex(digits) => Some(KeyShape::Ton),
        _ => None,
    }
}

fn base58_shape(line: &str) -> Option<KeyShape> {
    // The longest key in base58 is 64 bytes (88 characters); a longer word is not decoded at all.
    if line.len() > BASE58_LONGEST {
        return None;
    }
    let bytes = base58(line)?;
    if is_wif(&bytes) {
        Some(KeyShape::Bitcoin)
    } else if bytes.len() == 64 {
        Some(KeyShape::Solana)
    } else {
        None
    }
}

/// One word of key characters, long enough not to be text: a key of some form, even when no network fits it.
fn looks_like_key(line: &str) -> bool {
    line.len() >= KEY_LIKE
        && line
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
}

/// The network of a trimmed, non-blank line, or why it has none: `Format` for text (a seed phrase too, Q01),
/// `Network` for a key-like word that fits no network's form.
pub fn classify(line: &str) -> Result<KeyShape, LineRefusal> {
    if line.starts_with('[') {
        return is_keypair_array(line)
            .then_some(KeyShape::Solana)
            .ok_or(LineRefusal::Format);
    }
    if let Some(shape) = hex_shape(line) {
        return Ok(shape);
    }
    if is_sui_bech32(line) || is_sui_base64(line) {
        return Ok(KeyShape::Sui);
    }
    if let Some(shape) = base58_shape(line) {
        return Ok(shape);
    }
    if looks_like_key(line) {
        Err(LineRefusal::Network)
    } else {
        Err(LineRefusal::Format)
    }
}
