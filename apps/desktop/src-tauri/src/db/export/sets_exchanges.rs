//! Data sets of exchanges: accounts, balances, deposit addresses. A wallet in a cell is its label, or its address
//! when it has none.

use super::registry::{Reading, SetDef, number, secret, text};

pub(super) const EXCHANGES: SetDef = SetDef {
    id: "exchanges",
    period: false,
    columns: &[
        text("exchange", &["exchange_accounts.exchange"]),
        text(
            "account",
            &["exchange_accounts.label", "exchange_accounts.parent_id"],
        ),
        text("kind", &["exchange_accounts.kind"]),
        text("uid", &["exchange_accounts.external_id"]),
        text("permissions", &["exchange_accounts.permissions"]),
        text(
            "status",
            &[
                "exchange_reads.account_id",
                "exchange_reads.read_at",
                "exchange_reads.failed_at",
            ],
        ),
        number(
            "value_usd",
            &[
                "exchange_balances.usd_raw",
                "exchange_balances.usd_decimals",
            ],
        ),
        secret(
            "api_key",
            Reading::ExchangeApiKey,
            &["exchange_accounts.secret_id"],
        ),
        secret(
            "api_secret",
            Reading::ExchangeApiSecret,
            &["exchange_accounts.secret_id"],
        ),
        secret(
            "passphrase",
            Reading::ExchangePassphrase,
            &["exchange_accounts.secret_id"],
        ),
    ],
    // A sub-account is named after its main account: `Main / Sub`.
    query: "SELECT a.id, a.exchange, \
        CASE WHEN m.id IS NULL THEN a.label ELSE m.label || ' / ' || a.label END, \
        a.kind, a.external_id, a.permissions, \
        CASE WHEN r.failed_at IS NOT NULL AND (r.read_at IS NULL OR r.failed_at > r.read_at) THEN 'down' \
            WHEN r.read_at IS NOT NULL THEN 'ok' END, \
        (SELECT obsyd_decimal_sum(b.usd_raw, b.usd_decimals) FROM exchange_balances b WHERE b.account_id = a.id), \
        a.secret_id, a.secret_id, a.secret_id \
        FROM exchange_accounts a LEFT JOIN exchange_accounts m ON m.id = a.parent_id \
        LEFT JOIN exchange_reads r ON r.account_id = a.id \
        WHERE (?1 IS NULL OR a.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY a.exchange, COALESCE(m.label, a.label), a.kind, a.label, a.id LIMIT ?2",
};

/// Every stored asset of every account (E04, ADR 0062): the amounts of its last read and its value, when priced.
pub(super) const EXCHANGE_BALANCES: SetDef = SetDef {
    id: "exchange_balances",
    period: false,
    columns: &[
        text("exchange", &["exchange_balances.account_id"]),
        text("account", &[]),
        text("token", &["exchange_balances.asset"]),
        number(
            "free",
            &[
                "exchange_balances.free_raw",
                "exchange_balances.free_decimals",
            ],
        ),
        number(
            "locked",
            &[
                "exchange_balances.locked_raw",
                "exchange_balances.locked_decimals",
            ],
        ),
        number(
            "value_usd",
            &[
                "exchange_balances.usd_raw",
                "exchange_balances.usd_decimals",
            ],
        ),
    ],
    // The trading and the funding account of an asset (E10) are one row; a value only when every part has one.
    query: "SELECT MIN(b.id), a.exchange, \
        CASE WHEN m.id IS NULL THEN a.label ELSE m.label || ' / ' || a.label END, b.asset, \
        obsyd_decimal_sum(b.free_raw, b.free_decimals), obsyd_decimal_sum(b.locked_raw, b.locked_decimals), \
        CASE WHEN count(b.usd_raw) = count(*) THEN obsyd_decimal_sum(b.usd_raw, b.usd_decimals) END \
        FROM exchange_balances b JOIN exchange_accounts a ON a.id = b.account_id \
        LEFT JOIN exchange_accounts m ON m.id = a.parent_id \
        WHERE (?1 IS NULL OR b.id IN (SELECT value FROM json_each(?1))) \
        GROUP BY b.account_id, b.asset \
        ORDER BY a.exchange, COALESCE(m.label, a.label), a.kind, a.label, b.asset LIMIT ?2",
};

pub(super) const EXCHANGE_ADDRESSES: SetDef = SetDef {
    id: "exchange_addresses",
    period: false,
    columns: &[
        text("wallet", &["wallet_exchange_addresses.wallet_id"]),
        text(
            "exchange",
            &[
                "wallet_exchange_addresses.exchange_account_id",
                "exchange_accounts.exchange",
            ],
        ),
        text("account", &["exchange_accounts.label"]),
        text("network", &["wallet_exchange_addresses.network"]),
        text("address", &["wallet_exchange_addresses.address"]),
        text("memo", &["wallet_exchange_addresses.memo"]),
        text("source", &["wallet_exchange_addresses.source"]),
    ],
    query: "SELECT d.id, COALESCE(NULLIF(w.label, ''), w.address), a.exchange, a.label, d.network, d.address, \
        d.memo, d.source \
        FROM wallet_exchange_addresses d JOIN wallets w ON w.id = d.wallet_id \
        JOIN exchange_accounts a ON a.id = d.exchange_account_id \
        WHERE (?1 IS NULL OR d.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY a.exchange, a.label, w.created_at, w.id, d.network LIMIT ?2",
};
