//! The rows of the spot tab: the stored balances of the exchange's accounts by asset (E04 data, no request).

use super::math::{Amount, plus, zero};
use super::{QUOTE, SpotError, SpotRow};
use crate::commands::VaultHandle;
use crate::commands::wallets::{TokenAmount, UsdAmount};
use crate::db::{Database, DbError, SpotAsset, SpotHoldings};
use crate::signer::exchange::ExchangeId;
use crate::vault::{VaultError, VaultEvent, VaultState};

pub(super) type Events = Vec<VaultEvent>;

/// The database of an unlocked vault.
pub(super) fn open(vault: &VaultHandle, events: &mut Events) -> Result<Database, SpotError> {
    let (result, more) = vault.call(|v| match v.status()? {
        VaultState::Unlocked => Ok(v.store_mut().database()),
        _ => Err(VaultError::Locked),
    });
    events.extend(more);
    result.map_err(|_| SpotError::Locked)
}

pub(super) fn from_db(error: DbError) -> SpotError {
    match error {
        DbError::Closed => SpotError::Locked,
        _ => SpotError::Storage,
    }
}

/// An exchange of v1 by its ccxt id.
pub(super) fn exchange_of(text: &str) -> Result<ExchangeId, SpotError> {
    ExchangeId::parse(text).ok_or(SpotError::Unsupported)
}

/// Free and in orders over every lot.
pub(super) fn held(asset: &SpotAsset) -> Amount {
    asset
        .lots
        .iter()
        .fold(zero(), |sum, lot| plus(&plus(&sum, &lot.free), &lot.locked))
}

fn row(asset: &SpotAsset) -> SpotRow {
    let (raw, decimals) = held(asset);
    let usd = |value: &crate::db::Usd| UsdAmount {
        raw: value.raw.clone(),
        decimals: value.decimals,
    };
    SpotRow {
        asset: asset.asset.clone(),
        amount: TokenAmount { raw, decimals },
        accounts: u32::try_from(asset.lots.len()).unwrap_or(u32::MAX),
        price: asset.price.as_ref().map(usd),
        usd: asset.usd.as_ref().map(usd),
    }
}

pub fn spot_assets_with(
    vault: &VaultHandle,
    exchange: &str,
) -> (Result<Vec<SpotRow>, SpotError>, Events) {
    let mut events = Vec::new();
    let result = exchange_of(exchange).and_then(|exchange| {
        let database = open(vault, &mut events)?;
        let assets = SpotHoldings::new(database)
            .of_exchange(exchange.as_str(), QUOTE)
            .map_err(from_db)?;
        Ok(assets.iter().map(row).collect())
    });
    (result, events)
}
