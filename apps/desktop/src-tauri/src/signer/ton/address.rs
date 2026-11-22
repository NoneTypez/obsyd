//! TON addresses (N05, ADR 0056). An address is a workchain and the 32-byte hash of an account. The user-friendly
//! form is base64url of 36 bytes: a tag (0x11 bounceable, 0x51 non-bounceable; +0x80 for the test network), the
//! workchain byte, the hash and a CRC16-XMODEM of those 34 bytes. Wallets are written non-bounceable (`UQ…`, as
//! wallets show them), contracts bounceable (`EQ…`); the API speaks the raw form `0:<hex>`.

use std::fmt;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;

use crate::vault::TonPublicKey;

const BOUNCEABLE: u8 = 0x11;
const NON_BOUNCEABLE: u8 = 0x51;
/// Base64 of 36 bytes.
const FRIENDLY_LENGTH: usize = 48;

/// Why text is not a TON mainnet address.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressRefusal {
    /// Not a user-friendly or raw form, a wrong checksum, a test network tag or a workchain other than 0 and −1.
    Format,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct TonAddress {
    workchain: i8,
    hash: [u8; 32],
}

/// CRC16-XMODEM (polynomial 0x1021, start 0), the checksum of a user-friendly address.
pub(crate) fn crc16(bytes: &[u8]) -> u16 {
    let mut crc: u16 = 0;
    for byte in bytes {
        crc ^= u16::from(*byte) << 8;
        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 {
                (crc << 1) ^ 0x1021
            } else {
                crc << 1
            };
        }
    }
    crc
}

fn workchain_of(value: i64) -> Option<i8> {
    matches!(value, 0 | -1).then_some(value as i8)
}

fn parse_raw(text: &str) -> Option<TonAddress> {
    let (workchain, hex) = text.split_once(':')?;
    let workchain = workchain_of(workchain.parse().ok()?)?;
    if hex.len() != 64 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let mut hash = [0u8; 32];
    for (at, byte) in hash.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&hex[at * 2..at * 2 + 2], 16).ok()?;
    }
    Some(TonAddress { workchain, hash })
}

fn parse_friendly(text: &str) -> Option<TonAddress> {
    if text.len() != FRIENDLY_LENGTH {
        return None;
    }
    let url_safe = text.replace('+', "-").replace('/', "_");
    let bytes = URL_SAFE_NO_PAD.decode(url_safe).ok()?;
    if bytes.len() != 36 || crc16(&bytes[..34]) != u16::from_be_bytes([bytes[34], bytes[35]]) {
        return None;
    }
    if bytes[0] != BOUNCEABLE && bytes[0] != NON_BOUNCEABLE {
        return None;
    }
    let workchain = workchain_of(i64::from(bytes[1] as i8))?;
    let mut hash = [0u8; 32];
    hash.copy_from_slice(&bytes[2..34]);
    Some(TonAddress { workchain, hash })
}

impl TonAddress {
    /// The W5R1 wallet of a public key (workchain 0); the vault computes its account hash.
    pub fn of_wallet(key: &TonPublicKey) -> Self {
        Self {
            workchain: 0,
            hash: key.account_hash(),
        }
    }

    /// A user-friendly form (either alphabet, either bounce flag) or the raw form, spaces around ignored.
    pub fn parse(text: &str) -> Result<Self, AddressRefusal> {
        let text = text.trim();
        let parsed = if text.contains(':') {
            parse_raw(text)
        } else {
            parse_friendly(text)
        };
        parsed.ok_or(AddressRefusal::Format)
    }

    /// `<workchain>:<hex>` in lower case: how the address is asked of the API.
    pub fn raw(&self) -> String {
        let hex: String = self.hash.iter().map(|b| format!("{b:02x}")).collect();
        format!("{}:{hex}", self.workchain)
    }

    /// The bounceable form (`EQ…`): how contracts such as jetton masters are written.
    pub fn bounceable(&self) -> String {
        self.friendly(BOUNCEABLE)
    }

    fn friendly(&self, tag: u8) -> String {
        let mut bytes = Vec::with_capacity(36);
        bytes.push(tag);
        bytes.push(self.workchain as u8);
        bytes.extend_from_slice(&self.hash);
        let sum = crc16(&bytes);
        bytes.extend_from_slice(&sum.to_be_bytes());
        URL_SAFE_NO_PAD.encode(bytes)
    }
}

/// The non-bounceable form (`UQ…`): how a wallet is stored and shown.
impl fmt::Display for TonAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.friendly(NON_BOUNCEABLE))
    }
}
