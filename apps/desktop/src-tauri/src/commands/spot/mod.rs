//! The spot tab of an exchange card (EX-10, EX-11; E07, ADR 0064). `spot_assets` lists what the exchange's
//! accounts hold (E04 data); `quote_order`/`place_order` estimate and place one order; `preview_sale`/`run_sale`
//! sell chosen assets at market from every account that holds them, one order per asset and account, with a
//! partial result. Every order is signed by the core only inside a run that permits exactly it (`runs/orders.rs`).
//! Money is in the quote asset USDT, shown as dollars one to one (an estimate, as the screen says).

mod assets;
mod commands;
pub(in crate::commands) mod math;
mod node;
mod order;
mod sale;
mod sale_run;

pub use assets::spot_assets_with;
pub use commands::{
    SaleProgress, place_order, preview_sale, quote_order, retry_sale, run_sale, spot_assets,
    stop_sale,
};
pub use node::{MarketRules, SidecarSpot, SpotNode};
pub use order::{place_with, quote_with};
pub use sale::preview_with;
pub use sale_run::SaleGate;
pub use sale_run::{retry_with, run_with};

use serde::{Deserialize, Serialize};
use specta::Type;

use super::wallets::{TokenAmount, UsdAmount};

/// The asset every order trades against.
pub const QUOTE: &str = "USDT";

/// One asset of the spot tab: over every account of the exchange.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SpotRow {
    pub asset: String,
    /// Free and in orders, every account together.
    pub amount: TokenAmount,
    /// The accounts that hold it.
    pub accounts: u32,
    pub price: Option<UsdAmount>,
    pub usd: Option<UsdAmount>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum OrderSide {
    Buy,
    Sell,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum OrderType {
    Market,
    Limit,
}

/// An order as the form gives it: the account, the base asset against USDT, amounts as typed.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OrderRequest {
    pub account_id: String,
    pub base: String,
    pub side: OrderSide,
    pub kind: OrderType,
    pub amount: String,
    /// The price of a limit order; none at market.
    pub price: Option<String>,
}

/// The estimate of an order before it is placed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OrderQuote {
    /// Quantity × price (the limit price, or the last one at market).
    pub total: UsdAmount,
    pub fee: UsdAmount,
    /// What the account has free of the asset it gives: the base to sell, USDT to buy.
    pub available: TokenAmount,
    pub available_asset: String,
    pub enough: bool,
    /// Under the exchange's least quantity or value.
    pub below_min: bool,
}

/// The exchange's answer to an order: filled at once, or placed on its book.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlacedOrder {
    pub filled: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SaleMode {
    All,
    Part,
}

/// One asset to sell: all that is free, or a part of it (a quantity over every account).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaleItem {
    pub asset: String,
    pub mode: SaleMode,
    pub quantity: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaleRequest {
    pub exchange: String,
    pub items: Vec<SaleItem>,
}

/// One asset of a sale as it will go: its orders over its accounts, valued at the last price.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaleRow {
    pub asset: String,
    pub accounts: u32,
    pub quantity: TokenAmount,
    pub price: UsdAmount,
    pub proceeds: UsdAmount,
    pub fee: UsdAmount,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SkipReason {
    /// Below the exchange minimum on every account (`ex.sell.dust.min`).
    Min,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaleSkip {
    pub asset: String,
    pub reason: SkipReason,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SalePreview {
    pub rows: Vec<SaleRow>,
    pub skipped: Vec<SaleSkip>,
    /// The number of orders, the one a person types to confirm.
    pub orders: u32,
    /// Proceeds after fees.
    pub net: UsdAmount,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SaleStatus {
    Queued,
    Selling,
    Sold,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaleOutcome {
    pub asset: String,
    pub status: SaleStatus,
    pub proceeds: UsdAmount,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaleReport {
    pub rows: Vec<SaleOutcome>,
    /// Orders that failed; «Retry failed» sells them again under a new permit.
    pub failed_orders: u32,
    pub stopped: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum SpotError {
    Locked,
    UnknownAccount,
    UnknownAsset,
    /// An exchange without orders in v1 (HTX, Q79) or a pair the core cannot name.
    Unsupported,
    BadAmount,
    NotEnough,
    BelowMin,
    /// The typed number is not the number of orders.
    TypedMismatch,
    /// Nothing to sell, or no failed orders to retry.
    NothingToSell,
    /// Another sale runs.
    Busy,
    /// The exchange refused the order.
    Rejected,
    /// The core refused to sign it, or another refusal.
    Refused,
    Unreachable,
    SidecarUnavailable,
    Storage,
}

impl SpotError {
    /// The word of the run's log and the audit log.
    fn word(self) -> &'static str {
        match self {
            Self::Locked => "locked",
            Self::Rejected => "rejected",
            Self::Unreachable => "unreachable",
            Self::SidecarUnavailable => "no_sidecar",
            Self::Refused => "refused",
            _ => "invalid",
        }
    }
}

#[cfg(test)]
mod testing;
#[cfg(test)]
mod tests_order;
#[cfg(test)]
mod tests_sale;
