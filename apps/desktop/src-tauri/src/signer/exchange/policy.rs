//! The signing policy of Q34 (E01, ADR 0059). The core builds the string to sign itself, so it sees where a
//! request goes, when it was made and what it does; it signs only:
//! - for an origin of the exchange (production: one `https` origin each; tests and test networks name theirs);
//! - a request of now: its time within `WINDOW_MS` of the core's clock, and a receive window no longer;
//! - a read of v1 (the balance of the spot account, the permissions of the key and, since E05, the deposit address
//!   of the account in one network), or a spot order the core reads from the request itself (E07, `order.rs`):
//!   the caller signs an order only inside a permitted run (ADR 0006, 0064). The same holds for a withdrawal to
//!   a wallet (E06, `withdraw.rs`, ADR 0065) and for a transfer from the trading account to the funding account
//!   of the same account on OKX and KuCoin (E10, `transfer.rs`, ADR 0068). Anything else is refused.

use super::order::{OrderSpec, parse_order};
use super::schemes::split_url;
use super::stamp::stamp;
use super::transfer::{TransferSpec, is_transfer, parse_transfer};
use super::withdraw::{WithdrawSpec, is_withdrawal, parse_withdrawal};
use super::{ExchangeId, SignError, WireRequest};

/// How far the time of a request may be from the core's clock, either way.
pub const WINDOW_MS: u64 = 10_000;

const PRODUCTION: [(ExchangeId, &str); 8] = [
    (ExchangeId::Binance, "https://api.binance.com"),
    (ExchangeId::Bybit, "https://api.bybit.com"),
    (ExchangeId::Okx, "https://www.okx.com"),
    (ExchangeId::Kucoin, "https://api.kucoin.com"),
    (ExchangeId::Gate, "https://api.gateio.ws"),
    (ExchangeId::Mexc, "https://api.mexc.com"),
    (ExchangeId::Bingx, "https://open-api.bingx.com"),
    (ExchangeId::Htx, "https://api.huobi.pro"),
];

/// The reads of v1: method and path, `{id}` standing for one segment of digits.
const READS: [(ExchangeId, &str, &str); 36] = [
    (ExchangeId::Binance, "GET", "/api/v3/account"),
    (
        ExchangeId::Binance,
        "GET",
        "/sapi/v1/account/apiRestrictions",
    ),
    (ExchangeId::Bybit, "GET", "/v5/account/wallet-balance"),
    (ExchangeId::Bybit, "GET", "/v5/user/query-api"),
    (ExchangeId::Okx, "GET", "/api/v5/account/balance"),
    (ExchangeId::Okx, "GET", "/api/v5/account/config"),
    (ExchangeId::Kucoin, "GET", "/api/v1/accounts"),
    (ExchangeId::Kucoin, "GET", "/api/v1/user/api-key"),
    (ExchangeId::Gate, "GET", "/api/v4/spot/accounts"),
    (ExchangeId::Mexc, "GET", "/api/v3/account"),
    (ExchangeId::Bingx, "GET", "/openApi/spot/v1/account/balance"),
    (
        ExchangeId::Bingx,
        "GET",
        "/openApi/v1/account/apiPermissions",
    ),
    (ExchangeId::Htx, "GET", "/v1/account/accounts"),
    (ExchangeId::Htx, "GET", "/v1/account/accounts/{id}/balance"),
    // The deposit address of the account in one network (E05, ADR 0063).
    (
        ExchangeId::Binance,
        "GET",
        "/sapi/v1/capital/deposit/address",
    ),
    (ExchangeId::Bybit, "GET", "/v5/asset/deposit/query-address"),
    (ExchangeId::Okx, "GET", "/api/v5/asset/deposit-address"),
    (ExchangeId::Kucoin, "GET", "/api/v3/deposit-addresses"),
    (ExchangeId::Gate, "GET", "/api/v4/wallet/deposit_address"),
    (ExchangeId::Mexc, "GET", "/api/v3/capital/deposit/address"),
    (
        ExchangeId::Bingx,
        "GET",
        "/openApi/wallets/v1/capital/deposit/address",
    ),
    (ExchangeId::Htx, "GET", "/v2/account/deposit/address"),
    // The terms of a withdrawal and the withdrawal history of a batch (B01, ADR 0067); KuCoin's terms are public.
    (ExchangeId::Binance, "GET", "/sapi/v1/capital/config/getall"),
    (
        ExchangeId::Binance,
        "GET",
        "/sapi/v1/capital/withdraw/history",
    ),
    (ExchangeId::Bybit, "GET", "/v5/asset/coin/query-info"),
    (ExchangeId::Bybit, "GET", "/v5/asset/withdraw/query-record"),
    (ExchangeId::Okx, "GET", "/api/v5/asset/currencies"),
    (ExchangeId::Okx, "GET", "/api/v5/asset/withdrawal-history"),
    (ExchangeId::Kucoin, "GET", "/api/v1/withdrawals"),
    (ExchangeId::Gate, "GET", "/api/v4/wallet/withdraw_status"),
    (ExchangeId::Gate, "GET", "/api/v4/wallet/withdrawals"),
    (ExchangeId::Mexc, "GET", "/api/v3/capital/config/getall"),
    (ExchangeId::Mexc, "GET", "/api/v3/capital/withdraw/history"),
    (
        ExchangeId::Bingx,
        "GET",
        "/openApi/wallets/v1/capital/config/getall",
    ),
    (
        ExchangeId::Bingx,
        "GET",
        "/openApi/api/v3/capital/withdraw/history",
    ),
    // The funding account of OKX (E10, ADR 0068); KuCoin reads its own on `/api/v1/accounts` (`type=main`).
    (ExchangeId::Okx, "GET", "/api/v5/asset/balances"),
];

/// What a request the policy lets through does.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Operation {
    Read,
    /// A spot order: signed only when a run admits it.
    Order(OrderSpec),
    /// A withdrawal to a wallet: signed only when a run admits it.
    Withdraw(WithdrawSpec),
    /// A transfer from the trading account to the funding account (E10): signed only when a run admits it.
    Transfer(TransferSpec),
}

/// Where the core signs for each exchange.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SigningPolicy {
    origins: Vec<(ExchangeId, String)>,
}

impl SigningPolicy {
    /// Origins (`scheme://host[:port]`) per exchange: a stub exchange of the tests or a test network.
    pub fn new(origins: Vec<(ExchangeId, String)>) -> Self {
        Self { origins }
    }

    /// The hosts of the exchanges themselves, `https` only.
    pub fn production() -> Self {
        Self::new(
            PRODUCTION
                .iter()
                .map(|&(id, origin)| (id, origin.to_owned()))
                .collect(),
        )
    }

    pub fn origins(&self, exchange: ExchangeId) -> Vec<&str> {
        self.origins
            .iter()
            .filter(|(id, _)| *id == exchange)
            .map(|(_, origin)| origin.as_str())
            .collect()
    }

    /// What `request` does when the core may sign it for `exchange` at `now_ms`.
    pub fn check(
        &self,
        exchange: ExchangeId,
        request: &WireRequest,
        now_ms: u64,
    ) -> Result<Operation, SignError> {
        let (scheme, authority, path_and_query) = split_url(&request.url)?;
        let origin = format!("{scheme}://{authority}");
        if !self.origins(exchange).contains(&origin.as_str()) {
            return Err(SignError::HostNotAllowed);
        }
        let path = path_and_query.split('?').next().unwrap_or("");
        let operation = if is_read(exchange, &request.method, path) {
            Operation::Read
        } else if is_withdrawal(exchange, &request.method, path) {
            Operation::Withdraw(parse_withdrawal(exchange, request)?)
        } else if is_transfer(exchange, &request.method, path) {
            Operation::Transfer(parse_transfer(exchange, request)?)
        } else {
            Operation::Order(parse_order(exchange, request)?)
        };
        let stamp = stamp(exchange, request)?;
        let fresh = stamp.at_ms.abs_diff(now_ms) <= WINDOW_MS;
        let short = stamp
            .receive_window_ms
            .is_none_or(|window| window <= WINDOW_MS);
        if fresh && short {
            Ok(operation)
        } else {
            Err(SignError::StaleTimestamp)
        }
    }
}

fn is_read(exchange: ExchangeId, method: &str, path: &str) -> bool {
    READS.iter().any(|&(id, read_method, pattern)| {
        id == exchange && read_method == method && matches(pattern, path)
    })
}

fn matches(pattern: &str, path: &str) -> bool {
    let mut patterns = pattern.split('/');
    let mut segments = path.split('/');
    loop {
        match (patterns.next(), segments.next()) {
            (None, None) => return true,
            (Some("{id}"), Some(segment)) => {
                if segment.is_empty() || !segment.bytes().all(|b| b.is_ascii_digit()) {
                    return false;
                }
            }
            (Some(expected), Some(segment)) if expected == segment => {}
            _ => return false,
        }
    }
}
