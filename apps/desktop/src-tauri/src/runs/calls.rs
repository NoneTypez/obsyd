//! Contract calls of a plugin (PL02, ADR 0082): the edge of the model ([[04-Архитектура]]). The core cannot read
//! what an arbitrary call does, so it checks what it can: the called contract is on the run's contract list for that
//! network, the native value is the claimed one and is counted into the spend, and data that moves assets past the
//! allow list is refused — `transfer` and `approve` are judged as the token kinds are (the recipient, the spender on
//! the list), and the other asset moves of ERC-20, ERC-721 and ERC-1155 (`transferFrom`, `increaseAllowance`,
//! `setApprovalForAll`, `permit`, `safeTransferFrom`, `safeBatchTransferFrom`) are never signed in a call.

use super::RunError;
use super::transfers::Claimed;
use crate::db::{AllowKind, decimal};
use crate::limits::Usd;
use crate::signer::evm::EvmAddress;
use crate::signer::evm::tx::{Eip1559Tx, TokenCall, decode_token_call};

const TRANSFER: [u8; 4] = [0xa9, 0x05, 0x9c, 0xbb];
const APPROVE: [u8; 4] = [0x09, 0x5e, 0xa7, 0xb3];

/// Asset moves a call never carries: their selectors, by the signature they hash.
pub(super) const ASSET_MOVES: [[u8; 4]; 9] = [
    // transferFrom(address,address,uint256)
    [0x23, 0xb8, 0x72, 0xdd],
    // increaseAllowance(address,uint256)
    [0x39, 0x50, 0x93, 0x51],
    // setApprovalForAll(address,bool)
    [0xa2, 0x2c, 0xb4, 0x65],
    // permit(address,address,uint256,uint256,uint8,bytes32,bytes32) — EIP-2612
    [0xd5, 0x05, 0xac, 0xcf],
    // permit(address,address,uint256,uint256,bool,uint8,bytes32,bytes32) — DAI
    [0x8f, 0xcb, 0xaf, 0x0c],
    // safeTransferFrom(address,address,uint256)
    [0x42, 0x84, 0x2e, 0x0e],
    // safeTransferFrom(address,address,uint256,bytes)
    [0xb8, 0x8d, 0x4f, 0xde],
    // safeTransferFrom(address,address,uint256,uint256,bytes) — ERC-1155
    [0xf2, 0x42, 0x43, 0x2a],
    // safeBatchTransferFrom(address,address,uint256[],uint256[],bytes) — ERC-1155
    [0x2e, 0xb2, 0xc2, 0xd6],
];

/// The addresses the allow list must hold for a call, or the refusal: the claim names the contract it calls (as
/// both its recipient and its contract) and the value it sends.
pub(super) fn call_addresses(
    tx: &Eip1559Tx,
    claim: &Claimed,
) -> Result<Vec<(AllowKind, EvmAddress)>, RunError> {
    let mismatch = Err(RunError::ClaimMismatch);
    let Some(contract) = claim.contract else {
        return mismatch;
    };
    let same = tx.to == contract && claim.recipient == contract && tx.value == claim.amount;
    let Some(selector) = tx.data.get(..4) else {
        return mismatch;
    };
    if !same || ASSET_MOVES.iter().any(|moves| moves == selector) {
        return mismatch;
    }
    let mut addresses = vec![(AllowKind::Contract, contract)];
    if selector == TRANSFER || selector == APPROVE {
        match decode_token_call(&tx.data) {
            Some(TokenCall::Transfer { to, .. }) => addresses.push((AllowKind::Recipient, to)),
            Some(TokenCall::Approve { spender, .. }) => {
                addresses.push((AllowKind::Contract, spender));
            }
            None => return mismatch,
        }
    }
    Ok(addresses)
}

/// The native value of a call in USD at the price of the network's coin, counted into the spend.
pub(super) fn value_usd(tx: &Eip1559Tx, price: &Usd, decimals: u32) -> Option<Usd> {
    let (price_raw, price_decimals) = price.raw();
    let (raw, scale) =
        decimal::multiply(&tx.value.to_decimal(), decimals, price_raw, price_decimals)?;
    Usd::from_raw(&raw, scale)
}
