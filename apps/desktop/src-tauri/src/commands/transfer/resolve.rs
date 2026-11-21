//! A transfer request read against what the core knows (W07, ADR 0052): the wallet is a stored EVM wallet, the
//! network is one the core can reach, the asset is its native coin or a listed token, the recipient is an address and
//! the amount fits the asset's decimals. Nothing here talks to the network.

use super::node::TransferCall;
use super::{TransferError, TransferRequest};
use crate::commands::evm_data::tokens_of;
use crate::commands::net::{SourceKind, resolve_sources};
use crate::db::{Database, DbError, Wallets};
use crate::signer::evm::{CHAIN_KEY, EvmAddress};

/// The decimals of the native coin of every EVM network.
pub const NATIVE_DECIMALS: u32 = 18;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Resolved {
    pub call: TransferCall,
    /// `evm:<chain id>`.
    pub network: String,
    /// The native coin of the network.
    pub symbol: String,
    /// The asset as the screen names it (the native symbol or the token symbol).
    pub asset: String,
    pub decimals: u32,
}

pub fn resolve(database: &Database, request: &TransferRequest) -> Result<Resolved, TransferError> {
    let wallet = match Wallets::new(database.clone()).get(&request.wallet_id) {
        Err(DbError::NotFound) => return Err(TransferError::UnknownWallet),
        Err(DbError::Closed) => return Err(TransferError::Locked),
        Err(_) => return Err(TransferError::Storage),
        Ok(wallet) => wallet,
    };
    if wallet.chain_key != CHAIN_KEY {
        return Err(TransferError::Unsupported);
    }
    let source = resolve_sources(Some(database))
        .into_iter()
        .find(|source| source.kind == SourceKind::Evm && source.network_key() == request.network)
        .ok_or(TransferError::Unsupported)?;
    let recipient = EvmAddress::parse(request.to.trim()).map_err(|_| TransferError::BadAddress)?;
    let (contract, asset, decimals) = if request.asset == source.symbol {
        (None, source.symbol.clone(), NATIVE_DECIMALS)
    } else {
        let token = tokens_of(&request.network)
            .iter()
            .find(|token| token.symbol == request.asset)
            .ok_or(TransferError::Unsupported)?;
        let contract = EvmAddress::parse(&token.address).map_err(|_| TransferError::Storage)?;
        (
            Some(contract.to_string()),
            token.symbol.clone(),
            token.decimals,
        )
    };
    let amount = base_units(request.amount.trim(), decimals).ok_or(TransferError::BadAmount)?;
    Ok(Resolved {
        call: TransferCall {
            rpc_url: source.rpc_url.clone(),
            from: wallet.address,
            recipient: recipient.to_string(),
            amount,
            contract,
        },
        network: request.network.clone(),
        symbol: source.symbol,
        asset,
        decimals,
    })
}

/// `0.40` with 18 decimals to `400000000000000000`: plain digits with at most one point and no more fraction
/// digits than the asset has; zero is not an amount.
pub fn base_units(text: &str, decimals: u32) -> Option<String> {
    let (whole, fraction) = text.split_once('.').unwrap_or((text, ""));
    let digits = |part: &str| part.bytes().all(|byte| byte.is_ascii_digit());
    let fits = fraction.len() <= decimals as usize && !(whole.is_empty() && fraction.is_empty());
    if !digits(whole) || !digits(fraction) || !fits || (text.contains('.') && fraction.is_empty()) {
        return None;
    }
    let padding = "0".repeat(decimals as usize - fraction.len());
    let units = format!("{whole}{fraction}{padding}");
    let units = units.trim_start_matches('0');
    (!units.is_empty() && units.len() <= 78).then(|| units.to_owned())
}
