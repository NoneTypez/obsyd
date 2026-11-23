//! Planning a sale of chosen assets at market (EX-11). An asset is sold from every account that holds it: one
//! order per account, taken main account first, each quantity down to the exchange's step; an account whose part
//! is under the exchange minimum is left out, an asset with no order left is skipped (`ex.sell.dust.min`). The
//! person types the number of orders ([[0020]]); `sale_run.rs` sells them.

use super::assets::{Events, exchange_of, from_db, open};
use super::math::{Amount, cmp, fee_of, is_zero, min, minus, parse, plus, round_down, times, zero};
use super::node::SpotNode;
use super::order::below_min;
use super::{
    QUOTE, SaleItem, SaleMode, SalePreview, SaleRequest, SaleRow, SaleSkip, SkipReason, SpotError,
};
use crate::commands::VaultHandle;
use crate::commands::wallets::{TokenAmount, UsdAmount};
use crate::db::{Database, SpotAsset, SpotHoldings};
use crate::signer::exchange::{ExchangeId, exchange_symbol};

/// One order of a sale.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Planned {
    pub(super) asset: String,
    pub(super) symbol: String,
    pub(super) account: String,
    pub(super) quantity: Amount,
    /// The last price of the pair the order was valued at.
    pub(super) price: Amount,
    pub(super) proceeds: Amount,
    pub(super) fee: Amount,
}

fn free_total(asset: &SpotAsset) -> Amount {
    asset
        .lots
        .iter()
        .fold(zero(), |sum, lot| plus(&sum, &lot.free))
}

/// The orders of one asset, or none when every account's part is under the minimum.
fn plan_asset(
    exchange: ExchangeId,
    node: &dyn SpotNode,
    asset: &SpotAsset,
    item: &SaleItem,
) -> Result<Vec<Planned>, SpotError> {
    let free = free_total(asset);
    let target = match (item.mode, item.quantity.as_deref()) {
        (SaleMode::All, _) => free.clone(),
        (SaleMode::Part, Some(quantity)) => parse(quantity).ok_or(SpotError::BadAmount)?,
        (SaleMode::Part, None) => return Err(SpotError::BadAmount),
    };
    if is_zero(&target) {
        return Err(SpotError::BadAmount);
    }
    if cmp(&target, &free).is_gt() {
        return Err(SpotError::NotEnough);
    }
    let symbol = exchange_symbol(exchange, &asset.asset, QUOTE).ok_or(SpotError::Unsupported)?;
    let rules = node.market(exchange, &symbol)?;
    let mut left = target;
    let mut orders = Vec::new();
    for lot in &asset.lots {
        let take = min(&lot.free, &left);
        left = minus(&left, &take);
        let quantity = round_down(&take, &rules.qty_step);
        let proceeds = times(&quantity, &rules.last);
        if !below_min(&rules, &quantity, &proceeds) {
            orders.push(Planned {
                asset: asset.asset.clone(),
                symbol: symbol.clone(),
                account: lot.account_id.clone(),
                fee: fee_of(&proceeds),
                price: rules.last.clone(),
                quantity,
                proceeds,
            });
        }
    }
    Ok(orders)
}

pub(super) fn plan(
    database: &Database,
    node: &dyn SpotNode,
    request: &SaleRequest,
) -> Result<(ExchangeId, Vec<Planned>, Vec<SaleSkip>), SpotError> {
    let exchange = exchange_of(&request.exchange)?;
    if exchange == ExchangeId::Htx {
        return Err(SpotError::Unsupported);
    }
    let holdings = SpotHoldings::new(database.clone())
        .of_exchange(exchange.as_str(), QUOTE)
        .map_err(from_db)?;
    let (mut orders, mut skipped) = (Vec::new(), Vec::new());
    for item in &request.items {
        let asset = holdings
            .iter()
            .find(|held| held.asset == item.asset)
            .ok_or(SpotError::UnknownAsset)?;
        let planned = plan_asset(exchange, node, asset, item)?;
        if planned.is_empty() {
            skipped.push(SaleSkip {
                asset: item.asset.clone(),
                reason: SkipReason::Min,
            });
        }
        orders.extend(planned);
    }
    Ok((exchange, orders, skipped))
}

pub(super) fn usd((raw, decimals): Amount) -> UsdAmount {
    UsdAmount { raw, decimals }
}

/// The assets of `orders` in their order, each once.
pub(super) fn assets_of(orders: &[Planned]) -> Vec<String> {
    let mut assets: Vec<String> = Vec::new();
    for order in orders {
        if !assets.contains(&order.asset) {
            assets.push(order.asset.clone());
        }
    }
    assets
}

fn preview_of(orders: &[Planned], skipped: Vec<SaleSkip>) -> SalePreview {
    let mut net = zero();
    let rows = assets_of(orders)
        .into_iter()
        .map(|asset| {
            let own: Vec<&Planned> = orders.iter().filter(|o| o.asset == asset).collect();
            let sum =
                |pick: fn(&Planned) -> &Amount| own.iter().fold(zero(), |s, o| plus(&s, pick(o)));
            let (quantity, proceeds, fee) =
                (sum(|o| &o.quantity), sum(|o| &o.proceeds), sum(|o| &o.fee));
            net = plus(&net, &minus(&proceeds, &fee));
            let price = own[0].price.clone();
            let (raw, decimals) = quantity;
            SaleRow {
                asset,
                accounts: u32::try_from(own.len()).unwrap_or(u32::MAX),
                quantity: TokenAmount { raw, decimals },
                price: usd(price),
                proceeds: usd(proceeds),
                fee: usd(fee),
            }
        })
        .collect();
    SalePreview {
        rows,
        skipped,
        orders: u32::try_from(orders.len()).unwrap_or(u32::MAX),
        net: usd(net),
    }
}

pub fn preview_with(
    vault: &VaultHandle,
    node: &dyn SpotNode,
    request: &SaleRequest,
) -> (Result<SalePreview, SpotError>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events).and_then(|database| {
        let (_, orders, skipped) = plan(&database, node, request)?;
        Ok(preview_of(&orders, skipped))
    });
    (result, events)
}
