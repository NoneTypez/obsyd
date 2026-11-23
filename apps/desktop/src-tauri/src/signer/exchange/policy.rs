//! The signing policy of Q34 (E01, ADR 0059). The core builds the string to sign itself, so it sees where a
//! request goes, when it was made and what it does; it signs only:
//! - for an origin of the exchange (production: one `https` origin each; tests and test networks name theirs);
//! - a request of now: its time within `WINDOW_MS` of the core's clock, and a receive window no longer;
//! - a read of v1 (the balance of the spot account, the permissions of the key and, since E05, the deposit address
//!   of the account in one network). Orders, withdrawals and
//!   transfers need a permitted run (ADR 0006), which E06/E07 bring; until then they are refused.

use super::schemes::split_url;
use super::stamp::stamp;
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
const READS: [(ExchangeId, &str, &str); 22] = [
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
];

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

    /// `Ok` when the core may sign `request` for `exchange` at `now_ms`.
    pub fn check(
        &self,
        exchange: ExchangeId,
        request: &WireRequest,
        now_ms: u64,
    ) -> Result<(), SignError> {
        let (scheme, authority, path_and_query) = split_url(&request.url)?;
        let origin = format!("{scheme}://{authority}");
        if !self.origins(exchange).contains(&origin.as_str()) {
            return Err(SignError::HostNotAllowed);
        }
        let path = path_and_query.split('?').next().unwrap_or("");
        if !is_read(exchange, &request.method, path) {
            return Err(SignError::OperationNotAllowed);
        }
        let stamp = stamp(exchange, request)?;
        let fresh = stamp.at_ms.abs_diff(now_ms) <= WINDOW_MS;
        let short = stamp
            .receive_window_ms
            .is_none_or(|window| window <= WINDOW_MS);
        if fresh && short {
            Ok(())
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
