//! Data sets of people and their money: wallets, profiles, balances, transaction history.
//! Multi-line cells join their lines with `char(10)`; a gated multi-line cell lists secret ids in the same order as
//! the open cell it belongs to, so line N of `private_keys` is the key of line N of `wallets`.

use super::registry::{Reading, SetDef, number, secret, text};

pub(super) const WALLETS: SetDef = SetDef {
    id: "wallets",
    period: false,
    columns: &[
        text("address", &["wallets.address"]),
        text("network", &["wallets.chain_key"]),
        text("label", &["wallets.label"]),
        text("profile", &["wallets.profile_id", "profiles.label"]),
        text(
            "balances",
            &[
                "balances.wallet_id",
                "balances.chain_key",
                "balances.asset",
                "balances.amount_raw",
                "balances.amount_decimals",
            ],
        ),
        number("value_usd", &["balances.usd_raw", "balances.usd_decimals"]),
        text("updated", &["balances.fetched_at"]),
        secret("private_key", Reading::WalletKey, &["wallets.secret_id"]),
    ],
    query: "SELECT w.id, w.address, w.chain_key, w.label, p.label, \
        (SELECT group_concat(b.chain_key || ' ' || b.asset || ' ' || obsyd_decimal(b.amount_raw, b.amount_decimals), \
            char(10) ORDER BY b.chain_key, b.asset) FROM balances b WHERE b.wallet_id = w.id), \
        (SELECT obsyd_decimal_sum(b.usd_raw, b.usd_decimals) FROM balances b WHERE b.wallet_id = w.id), \
        (SELECT max(b.fetched_at) FROM balances b WHERE b.wallet_id = w.id), \
        w.secret_id \
        FROM wallets w LEFT JOIN profiles p ON p.id = w.profile_id \
        WHERE (?1 IS NULL OR w.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY w.created_at, w.id LIMIT ?2",
};

pub(super) const PROFILES: SetDef = SetDef {
    id: "profiles",
    period: false,
    columns: &[
        text("name", &["profiles.label"]),
        text("group", &["profiles.group_id", "profile_groups.name"]),
        text("notes", &["profiles.notes"]),
        text(
            "wallets",
            &["wallets.profile_id", "wallets.chain_key", "wallets.address"],
        ),
        text(
            "balances",
            &[
                "balances.wallet_id",
                "balances.asset",
                "balances.amount_raw",
                "balances.amount_decimals",
            ],
        ),
        text(
            "proxy",
            &[
                "profiles.proxy_id",
                "proxies.scheme",
                "proxies.host",
                "proxies.port",
            ],
        ),
        text("proxy_login", &["proxies.login"]),
        secret(
            "proxy_password",
            Reading::ProxyPassword,
            &["proxies.secret_id"],
        ),
        text(
            "accounts",
            &[
                "profile_accounts.profile_id",
                "profile_accounts.kind",
                "profile_accounts.login",
            ],
        ),
        secret(
            "account_secrets",
            Reading::AccountSecret,
            &["profile_accounts.secret_id"],
        ),
        secret("private_keys", Reading::WalletKey, &["wallets.secret_id"]),
        text(
            "progress",
            &[
                "task_completions.profile_id",
                "task_completions.task_id",
                "projects.name",
            ],
        ),
        number("value_usd", &["balances.usd_raw", "balances.usd_decimals"]),
    ],
    query: "SELECT p.id, p.label, g.name, p.notes, \
        (SELECT group_concat(w.chain_key || ' ' || w.address, char(10) ORDER BY w.chain_key, w.address) \
            FROM wallets w WHERE w.profile_id = p.id), \
        (SELECT group_concat(b.chain_key || ' ' || b.asset || ' ' || obsyd_decimal(b.amount_raw, b.amount_decimals), \
            char(10) ORDER BY b.chain_key, b.asset) FROM balances b JOIN wallets w ON w.id = b.wallet_id \
            WHERE w.profile_id = p.id), \
        CASE WHEN x.id IS NULL THEN NULL ELSE x.scheme || '://' || x.host || ':' || x.port END, \
        x.login, x.secret_id, \
        (SELECT group_concat(a.kind || ' ' || a.login, char(10) ORDER BY a.kind, a.login) \
            FROM profile_accounts a WHERE a.profile_id = p.id), \
        (SELECT group_concat(COALESCE(a.secret_id, ''), char(10) ORDER BY a.kind, a.login) \
            FROM profile_accounts a WHERE a.profile_id = p.id), \
        (SELECT group_concat(w.secret_id, char(10) ORDER BY w.chain_key, w.address) \
            FROM wallets w WHERE w.profile_id = p.id), \
        (SELECT group_concat(pj.name || ' ' \
            || (SELECT count(DISTINCT c.task_id) FROM task_completions c WHERE c.project_id = pj.id AND c.profile_id = p.id) \
            || '/' || (SELECT count(*) FROM project_tasks t WHERE t.project_id = pj.id), char(10) ORDER BY pj.name) \
            FROM projects pj WHERE EXISTS (SELECT 1 FROM task_completions c \
                WHERE c.project_id = pj.id AND c.profile_id = p.id)), \
        (SELECT obsyd_decimal_sum(b.usd_raw, b.usd_decimals) FROM balances b JOIN wallets w ON w.id = b.wallet_id \
            WHERE w.profile_id = p.id) \
        FROM profiles p LEFT JOIN profile_groups g ON g.id = p.group_id LEFT JOIN proxies x ON x.id = p.proxy_id \
        WHERE (?1 IS NULL OR p.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY p.created_at, p.id LIMIT ?2",
};

pub(super) const BALANCES: SetDef = SetDef {
    id: "balances",
    period: false,
    columns: &[
        text(
            "wallet",
            &["balances.wallet_id", "wallets.label", "wallets.address"],
        ),
        text("network", &["balances.chain_key"]),
        text("token", &["balances.asset"]),
        number(
            "amount",
            &["balances.amount_raw", "balances.amount_decimals"],
        ),
        number("price_usd", &["prices.usd_raw", "prices.usd_decimals"]),
        number("value_usd", &["balances.usd_raw", "balances.usd_decimals"]),
    ],
    query: "SELECT b.id, COALESCE(NULLIF(w.label, ''), w.address), b.chain_key, b.asset, \
        obsyd_decimal(b.amount_raw, b.amount_decimals), obsyd_decimal(pr.usd_raw, pr.usd_decimals), \
        obsyd_decimal(b.usd_raw, b.usd_decimals) \
        FROM balances b JOIN wallets w ON w.id = b.wallet_id LEFT JOIN prices pr ON pr.asset = b.asset \
        WHERE (?1 IS NULL OR b.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY w.created_at, w.id, b.chain_key, b.asset LIMIT ?2",
};

pub(super) const TRANSACTIONS: SetDef = SetDef {
    id: "transactions",
    period: false,
    columns: &[
        text("wallet", &["transactions.wallet_id"]),
        text("network", &["transactions.chain_key"]),
        text("hash", &["transactions.hash"]),
        text("direction", &["transactions.direction"]),
        text("token", &["transactions.asset"]),
        number(
            "amount",
            &["transactions.amount_raw", "transactions.amount_decimals"],
        ),
        number(
            "fee",
            &["transactions.fee_raw", "transactions.fee_decimals"],
        ),
        text("status", &["transactions.status"]),
        text("time", &["transactions.ts"]),
    ],
    query: "SELECT t.id, COALESCE(NULLIF(w.label, ''), w.address), t.chain_key, t.hash, t.direction, t.asset, \
        obsyd_decimal(t.amount_raw, t.amount_decimals), obsyd_decimal(t.fee_raw, t.fee_decimals), t.status, t.ts \
        FROM transactions t JOIN wallets w ON w.id = t.wallet_id \
        WHERE (?1 IS NULL OR t.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY t.ts, t.id LIMIT ?2",
};
