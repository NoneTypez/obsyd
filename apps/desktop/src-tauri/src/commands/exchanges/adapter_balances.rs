//! The balances of an account of an own exchange through its adapter (E09b, ADR 0092): the operation `balances` of
//! the same call as the key check (`call_adapter`). The adapter answers its assets as exact decimal text; anything
//! out of that shape is a failure, so the account keeps its last data and its exchange reads «not responding».

use serde::Deserialize;
use serde_json::Value;

use super::adapter::{AdapterSide, call_adapter, value_of};
use super::balances::assets_of;
use super::flow::from_db;
use super::venue::Venue;
use super::{ExchangeError, SpotBalance};
use crate::commands::VaultHandle;
use crate::db::{Database, ExchangeAsset, ExchangeBalances, ExchangeWallet};
use crate::vault::VaultEvent;

/// The most assets one answer may list.
const MOST_ASSETS: usize = 1000;
/// The longest symbol of an asset.
const SYMBOL_MAX: usize = 16;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Held {
    asset: String,
    free: String,
    locked: String,
}

/// Digits with at most one point between digits: no sign, no exponent, no spaces inside.
fn plain_amount(text: &str) -> bool {
    let mut parts = text.trim().splitn(2, '.');
    let digits = |part: Option<&str>| {
        part.is_some_and(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
    };
    let whole = parts.next();
    digits(whole) && parts.next().is_none_or(|fraction| digits(Some(fraction)))
}

fn spot_of(held: Held) -> Result<SpotBalance, ExchangeError> {
    let symbol = held.asset.trim();
    let plain = !symbol.is_empty()
        && symbol.len() <= SYMBOL_MAX
        && symbol.chars().all(|c| c.is_ascii_alphanumeric())
        && plain_amount(&held.free)
        && plain_amount(&held.locked);
    let asset = ExchangeAsset::parse(symbol, &held.free, &held.locked)
        .filter(|_| plain)
        .ok_or(ExchangeError::Refused)?;
    Ok(SpotBalance {
        asset: asset.asset,
        free: held.free.trim().to_owned(),
        locked: held.locked.trim().to_owned(),
    })
}

fn balances_of(value: &Value) -> Result<Vec<SpotBalance>, ExchangeError> {
    let held: Vec<Held> =
        serde_json::from_value(value.clone()).map_err(|_| ExchangeError::Refused)?;
    if held.len() > MOST_ASSETS {
        return Err(ExchangeError::Refused);
    }
    held.into_iter().map(spot_of).collect()
}

/// Reads the spot balances of an account of an own exchange through the adapter installed under `key`.
pub fn balances_adapter_with(
    vault: &VaultHandle,
    side: &AdapterSide<'_>,
    key: &str,
    account: &str,
) -> (Result<Vec<SpotBalance>, ExchangeError>, Vec<VaultEvent>) {
    let (reply, events) = call_adapter(vault, side, key, account, "balances");
    let read = reply.and_then(|reply| value_of(&reply).and_then(balances_of));
    (read, events)
}

/// Reads the accounts of one own exchange in turn through its adapter; without adapters in the node, or with an
/// adapter that does not answer whole, an account keeps its data and is marked. `(written, every account answered)`.
pub(super) fn read_own(
    vault: &VaultHandle,
    database: &Database,
    side: Option<&AdapterSide<'_>>,
    exchange: &Venue,
    accounts: &[String],
    now: &str,
) -> (Result<(u32, bool), ExchangeError>, Vec<VaultEvent>) {
    let store = ExchangeBalances::new(database.clone());
    let key = exchange.adapter_key().unwrap_or_default();
    let (mut written, mut whole, mut events) = (0_u32, true, Vec::new());
    for account in accounts {
        let read = side.and_then(|side| {
            let (read, more) = balances_adapter_with(vault, side, key, account);
            events.extend(more);
            read.ok()
        });
        let stored = match read.as_deref().and_then(assets_of) {
            Some(assets) => store
                .replace_wallets(account, &[(ExchangeWallet::Trading, &assets[..])], now)
                .map(|n| written += u32::try_from(n).unwrap_or(u32::MAX)),
            None => {
                whole = false;
                store.mark_failed(account, now)
            }
        };
        if let Err(error) = stored {
            return (Err(from_db(error)), events);
        }
    }
    (Ok((written, whole)), events)
}
