//! EIP-191 messages (`personal_sign`, PL07): the text a plugin asks the core to sign for a site's sign-in. The core
//! hashes `"\x19Ethereum Signed Message:\n" + byte length + text` itself, so what it signs is always a prefixed text:
//! never a raw hash, never typed data (EIP-712 starts with `\x19\x01`, a control character the text may not hold).
//! A message is for a person to read: 1 to 2048 bytes of UTF-8, no control characters but tab and line breaks.

use super::tx::keccak;
use crate::vault::EvmSignature;

/// The longest message the core signs, in bytes of UTF-8.
pub const MAX_MESSAGE_BYTES: usize = 2048;

const PREFIX: &str = "\u{19}Ethereum Signed Message:\n";

/// Why a text is not signed. Never carries the text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MessageRefusal {
    Empty,
    TooLong,
    Control,
}

/// A text the core may sign.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message(String);

impl Message {
    pub fn parse(text: &str) -> Result<Self, MessageRefusal> {
        if text.is_empty() {
            return Err(MessageRefusal::Empty);
        }
        if text.len() > MAX_MESSAGE_BYTES {
            return Err(MessageRefusal::TooLong);
        }
        let allowed = |c: char| !c.is_control() || matches!(c, '\t' | '\n' | '\r');
        if !text.chars().all(allowed) {
            return Err(MessageRefusal::Control);
        }
        Ok(Self(text.to_owned()))
    }

    /// The hash the key signs.
    pub fn hash(&self) -> [u8; 32] {
        let mut bytes = format!("{PREFIX}{}", self.0.len()).into_bytes();
        bytes.extend_from_slice(self.0.as_bytes());
        keccak(&bytes)
    }
}

/// `0x`, r, s and v (27 or 28): the form of `personal_sign` and viem's `signMessage`.
pub fn signature_hex(signature: &EvmSignature) -> String {
    let mut bytes = Vec::with_capacity(65);
    bytes.extend_from_slice(&signature.r);
    bytes.extend_from_slice(&signature.s);
    bytes.push(27 + signature.y_parity);
    let digits: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("0x{digits}")
}
