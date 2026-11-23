//! The form of an exchange deposit address (E05, ADR 0063): the address a person enters, a CSV row brings or an
//! exchange returns is checked against the network of its binding before it is stored, and kept in the form the
//! core stores wallets of that network in (EIP-55, lower-case bech32, `UQ…` for TON).

use super::{bitcoin, cosmos, evm, solana, sui, ton};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DepositRefusal {
    /// Not a network key of the core (`evm:<chain id>`, `bitcoin`, `solana`, `cosmos`, `ton`, `sui`).
    Network,
    /// Not an address of that network.
    Format,
}

/// The family of a network key: the `wallets.chain_key` its wallets have.
pub fn family_of(network: &str) -> Option<&'static str> {
    if let Some(id) = network.strip_prefix("evm:") {
        let digits =
            !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()) && !id.starts_with('0');
        return digits.then_some(evm::CHAIN_KEY);
    }
    [
        bitcoin::CHAIN_KEY,
        solana::CHAIN_KEY,
        cosmos::CHAIN_KEY,
        ton::CHAIN_KEY,
        sui::CHAIN_KEY,
    ]
    .into_iter()
    .find(|&family| family == network)
}

/// The stored form of `text` as a deposit address in `network`.
pub fn deposit_address(network: &str, text: &str) -> Result<String, DepositRefusal> {
    let family = family_of(network).ok_or(DepositRefusal::Network)?;
    let text = text.trim();
    let stored = match family {
        evm::CHAIN_KEY => evm::EvmAddress::parse(text).ok().map(|a| a.to_string()),
        bitcoin::CHAIN_KEY => bitcoin::deposit_form(text),
        solana::CHAIN_KEY => solana::SolanaAddress::parse(text)
            .ok()
            .map(|a| a.to_string()),
        cosmos::CHAIN_KEY => cosmos::CosmosAddress::parse(text)
            .ok()
            .map(|a| a.to_string()),
        ton::CHAIN_KEY => ton::TonAddress::parse(text).ok().map(|a| a.to_string()),
        _ => sui::SuiAddress::parse(text).ok().map(|a| a.to_string()),
    };
    stored.ok_or(DepositRefusal::Format)
}
