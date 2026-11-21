//! EIP-1559 transactions (RN01a, ADR 0051): the core reads the transaction the sidecar built, checks it and builds
//! the bytes to sign itself, so what is signed is exactly what was checked.

use serde::Deserialize;
use sha3::{Digest, Keccak256};

use super::EvmAddress;
pub use super::rlp::Uint;
use super::rlp::{bytes, list};
use crate::vault::EvmSignature;

/// The type byte of EIP-1559 (EIP-2718 envelope).
const TYPE_EIP1559: u8 = 0x02;
/// `transfer(address,uint256)` and `approve(address,uint256)` of ERC-20.
const TRANSFER: [u8; 4] = [0xa9, 0x05, 0x9c, 0xbb];
const APPROVE: [u8; 4] = [0x09, 0x5e, 0xa7, 0xb3];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TxRefusal {
    Malformed,
}

/// The transaction as `sign_request` carries it: numbers as decimal text, `to` and `data` as hex.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WireTx {
    pub chain_id: u64,
    pub nonce: u64,
    pub max_priority_fee_per_gas: String,
    pub max_fee_per_gas: String,
    pub gas: String,
    pub to: String,
    pub value: String,
    pub data: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Eip1559Tx {
    pub chain_id: u64,
    pub nonce: u64,
    pub max_priority_fee_per_gas: Uint,
    pub max_fee_per_gas: Uint,
    pub gas: Uint,
    pub to: EvmAddress,
    pub value: Uint,
    pub data: Vec<u8>,
}

impl Eip1559Tx {
    pub fn from_wire(wire: &WireTx) -> Result<Self, TxRefusal> {
        let number = |text: &str| Uint::from_decimal(text).ok_or(TxRefusal::Malformed);
        Ok(Self {
            chain_id: wire.chain_id,
            nonce: wire.nonce,
            max_priority_fee_per_gas: number(&wire.max_priority_fee_per_gas)?,
            max_fee_per_gas: number(&wire.max_fee_per_gas)?,
            gas: number(&wire.gas)?,
            to: EvmAddress::parse(&wire.to).map_err(|_| TxRefusal::Malformed)?,
            value: number(&wire.value)?,
            data: hex_bytes(&wire.data).ok_or(TxRefusal::Malformed)?,
        })
    }

    fn fields(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(96 + self.data.len());
        bytes(&mut out, Uint::from_u64(self.chain_id).as_bytes());
        bytes(&mut out, Uint::from_u64(self.nonce).as_bytes());
        bytes(&mut out, self.max_priority_fee_per_gas.as_bytes());
        bytes(&mut out, self.max_fee_per_gas.as_bytes());
        bytes(&mut out, self.gas.as_bytes());
        bytes(&mut out, self.to.as_bytes());
        bytes(&mut out, self.value.as_bytes());
        bytes(&mut out, &self.data);
        out.extend_from_slice(&list(&[]));
        out
    }

    /// `0x02 ‖ rlp([chainId, nonce, tip, maxFee, gas, to, value, data, accessList])`, the access list empty.
    pub fn unsigned(&self) -> Vec<u8> {
        let mut out = vec![TYPE_EIP1559];
        out.extend_from_slice(&list(&self.fields()));
        out
    }

    /// What the key signs: Keccak-256 of the unsigned bytes.
    pub fn signing_hash(&self) -> [u8; 32] {
        keccak(&self.unsigned())
    }

    /// The signed transaction the network takes: the fields, then `yParity`, `r` and `s`.
    pub fn signed(&self, signature: &EvmSignature) -> Vec<u8> {
        let mut payload = self.fields();
        bytes(
            &mut payload,
            Uint::from_u64(u64::from(signature.y_parity)).as_bytes(),
        );
        for word in [&signature.r, &signature.s] {
            let value = Uint::from_be_slice(word).unwrap_or_else(|| Uint::from_u64(0));
            bytes(&mut payload, value.as_bytes());
        }
        let mut out = vec![TYPE_EIP1559];
        out.extend_from_slice(&list(&payload));
        out
    }

    /// The largest fee the transaction can pay, in wei: `gas × maxFeePerGas`, as decimal digits.
    pub fn max_fee_wei(&self) -> String {
        crate::db::decimal::multiply(
            &self.gas.to_decimal(),
            0,
            &self.max_fee_per_gas.to_decimal(),
            0,
        )
        .map_or_else(|| "0".to_owned(), |(digits, _)| digits)
    }
}

/// The two ERC-20 calls the core can read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TokenCall {
    Transfer { to: EvmAddress, amount: Uint },
    Approve { spender: EvmAddress, amount: Uint },
}

/// `selector ‖ address word ‖ amount word`, exactly 68 bytes, the high 12 bytes of the address word zero.
pub fn decode_token_call(data: &[u8]) -> Option<TokenCall> {
    if data.len() != 68 || data[4..16].iter().any(|byte| *byte != 0) {
        return None;
    }
    let mut address = [0u8; 20];
    address.copy_from_slice(&data[16..36]);
    let address = EvmAddress::from_bytes(address);
    let amount = Uint::from_be_slice(&data[36..68])?;
    match <[u8; 4]>::try_from(&data[..4]).ok()? {
        TRANSFER => Some(TokenCall::Transfer {
            to: address,
            amount,
        }),
        APPROVE => Some(TokenCall::Approve {
            spender: address,
            amount,
        }),
        _ => None,
    }
}

pub fn keccak(bytes: &[u8]) -> [u8; 32] {
    Keccak256::digest(bytes).into()
}

/// `0x` and an even number of hex digits; `0x` alone is no bytes.
pub fn hex_bytes(text: &str) -> Option<Vec<u8>> {
    let body = text.strip_prefix("0x")?;
    if body.len() % 2 != 0 || !body.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    (0..body.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(&body[at..at + 2], 16).ok())
        .collect()
}
