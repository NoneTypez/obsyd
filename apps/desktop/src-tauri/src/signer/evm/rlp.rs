//! Recursive length prefix (the Ethereum yellow paper, appendix B) for the one shape the core writes: a list of
//! byte strings with at most one empty list inside, and unsigned integers of at most 256 bits.

/// An unsigned integer of at most 256 bits as its minimal big-endian bytes (zero is no bytes), as RLP writes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Uint(Vec<u8>);

/// The most decimal digits read for one number (2^256 has 78).
const MAX_DIGITS: usize = 78;

impl Uint {
    /// Decimal digits only (no sign, point, exponent or `0x`); `None` above 2^256 - 1.
    pub fn from_decimal(text: &str) -> Option<Self> {
        if text.is_empty() || text.len() > MAX_DIGITS || !text.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        let mut word = [0u8; 32];
        for digit in text.bytes() {
            let mut carry = u16::from(digit - b'0');
            for byte in word.iter_mut().rev() {
                let value = u16::from(*byte) * 10 + carry;
                *byte = (value & 0xff) as u8;
                carry = value >> 8;
            }
            if carry != 0 {
                return None;
            }
        }
        Some(Self::from_be(&word))
    }

    /// Big-endian bytes of any length; leading zeros go. `None` above 32 significant bytes.
    pub fn from_be_slice(bytes: &[u8]) -> Option<Self> {
        let start = bytes.iter().position(|b| *b != 0).unwrap_or(bytes.len());
        (bytes.len() - start <= 32).then(|| Self(bytes[start..].to_vec()))
    }

    fn from_be(bytes: &[u8]) -> Self {
        let start = bytes.iter().position(|b| *b != 0).unwrap_or(bytes.len());
        Self(bytes[start..].to_vec())
    }

    pub fn from_u64(value: u64) -> Self {
        Self::from_be(&value.to_be_bytes())
    }

    pub fn as_bytes(&self) -> &[u8] {
        &self.0
    }

    pub fn is_zero(&self) -> bool {
        self.0.is_empty()
    }

    /// The decimal digits, `0` for zero.
    pub fn to_decimal(&self) -> String {
        let mut number = self.0.clone();
        let mut digits = Vec::new();
        while number.iter().any(|b| *b != 0) {
            let mut rest = 0u16;
            for byte in number.iter_mut() {
                let value = (rest << 8) | u16::from(*byte);
                *byte = (value / 10) as u8;
                rest = value % 10;
            }
            digits.push(b'0' + rest as u8);
        }
        if digits.is_empty() {
            return "0".to_owned();
        }
        digits.reverse();
        String::from_utf8(digits).unwrap_or_default()
    }
}

fn length_prefix(out: &mut Vec<u8>, short: u8, long: u8, len: usize) {
    if len <= 55 {
        out.push(short + len as u8);
        return;
    }
    let bytes = len.to_be_bytes();
    let start = bytes
        .iter()
        .position(|b| *b != 0)
        .unwrap_or(bytes.len() - 1);
    out.push(long + (bytes.len() - start) as u8);
    out.extend_from_slice(&bytes[start..]);
}

/// One byte string.
pub fn bytes(out: &mut Vec<u8>, value: &[u8]) {
    if let [single] = value
        && *single < 0x80
    {
        out.push(*single);
        return;
    }
    length_prefix(out, 0x80, 0xb7, value.len());
    out.extend_from_slice(value);
}

/// A list whose items are already encoded in `payload`.
pub fn list(payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(payload.len() + 9);
    length_prefix(&mut out, 0xc0, 0xf7, payload.len());
    out.extend_from_slice(payload);
    out
}
