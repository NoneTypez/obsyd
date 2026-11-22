//! Data sets of exchanges: accounts, balances, deposit addresses. A wallet in a cell is its label, or its address
//! when it has none.

use super::registry::{Reading, SetDef, number, secret, text};

pub(super) const EXCHANGES: SetDef = SetDef {
    id: "exchanges",
    columns: &[
        text("exchange", &["exchange_accounts.exchange"]),
        text(
            "account",
            &["exchange_accounts.label", "exchange_accounts.parent_id"],
        ),
        text("kind", &["exchange_accounts.kind"]),
        text("uid", &["exchange_accounts.external_id"]),
        text("permissions", &["exchange_accounts.permissions"]),
        text("status", &[]),
        number("value_usd", &[]),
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
        a.kind, a.external_id, a.permissions, NULL, NULL, a.secret_id, a.secret_id, a.secret_id \
        FROM exchange_accounts a LEFT JOIN exchange_accounts m ON m.id = a.parent_id \
        WHERE (?1 IS NULL OR a.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY a.exchange, COALESCE(m.label, a.label), a.kind, a.label, a.id LIMIT ?2",
};

/// No table yet (E04): the header only.
pub(super) const EXCHANGE_BALANCES: SetDef = SetDef {
    id: "exchange_balances",
    columns: &[
        text("exchange", &[]),
        text("account", &[]),
        text("token", &[]),
        number("free", &[]),
        number("locked", &[]),
        number("value_usd", &[]),
    ],
    query: "SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL WHERE 0 AND ?1 IS NULL LIMIT ?2",
};

pub(super) const EXCHANGE_ADDRESSES: SetDef = SetDef {
    id: "exchange_addresses",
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
        text("source", &[]),
    ],
    query: "SELECT d.id, COALESCE(NULLIF(w.label, ''), w.address), a.exchange, a.label, d.network, d.address, \
        d.memo, NULL \
        FROM wallet_exchange_addresses d JOIN wallets w ON w.id = d.wallet_id \
        JOIN exchange_accounts a ON a.id = d.exchange_account_id \
        WHERE (?1 IS NULL OR d.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY a.exchange, a.label, w.created_at, w.id, d.network LIMIT ?2",
};
