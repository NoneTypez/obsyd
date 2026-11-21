//! Base58 (the Bitcoin alphabet) for key lines (W04, N03): decoding judges the form of an import line, encoding
//! writes a WIF for «Show key». Every buffer that may hold a key is wiped on drop.

use zeroize::Zeroizing;

const ALPHABET: &[u8; 58] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/// Base58 to bytes, or `None` for a character outside the alphabet. Each leading `1` is a zero byte.
pub fn decode(text: &str) -> Option<Zeroizing<Vec<u8>>> {
    let mut bytes = Zeroizing::new(Vec::<u8>::new());
    for c in text.bytes() {
        let mut carry = ALPHABET.iter().position(|a| *a == c)? as u32;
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

/// Bytes to base58; each leading zero byte is a `1`.
pub fn encode(bytes: &[u8]) -> Zeroizing<String> {
    // Little-endian base-58 digits; ln 256 / ln 58 < 1.37, so 138 % of the length is room enough.
    let mut digits = Zeroizing::new(Vec::<u8>::with_capacity(bytes.len() * 138 / 100 + 1));
    for byte in bytes {
        let mut carry = u32::from(*byte);
        for digit in digits.iter_mut() {
            carry += u32::from(*digit) << 8;
            *digit = (carry % 58) as u8;
            carry /= 58;
        }
        while carry > 0 {
            digits.push((carry % 58) as u8);
            carry /= 58;
        }
    }
    let zeros = bytes.iter().take_while(|b| **b == 0).count();
    let mut text = Zeroizing::new(String::with_capacity(zeros + digits.len()));
    text.extend(std::iter::repeat_n('1', zeros));
    text.extend(
        digits
            .iter()
            .rev()
            .map(|d| char::from(ALPHABET[usize::from(*d)])),
    );
    text
}
