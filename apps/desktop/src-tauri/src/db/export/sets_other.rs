//! Data sets of the application itself: audit log, plugins, settings and data sources, rates, portfolio snapshots.

use super::registry::{Reading, SetDef, number, secret, text};

/// The audit log (ADR 0033 item 9) as the «Audit» tab shows it (L02): only the records of
/// `commands::journal::AUDIT_KINDS`, newest first; `action` is `category/action`, `object` the details and `result`
/// the action word; `shape_log` writes the three in words.
pub(super) const AUDIT: SetDef = SetDef {
    id: "audit",
    period: true,
    columns: &[
        text("time", &["activity_log.ts"]),
        text("action", &["activity_log.category"]),
        text("object", &["activity_log.details"]),
        text("result", &["activity_log.action"]),
    ],
    query: "SELECT l.id, l.ts, l.category || '/' || l.action, l.details, l.action FROM activity_log l \
        WHERE (l.category || '/' || l.action) IN ('wallets/reveal_key', 'wallets/reveal_denied', \
            'profiles/reveal_secret', 'profiles/reveal_denied', 'settings/reveal_key', 'settings/reveal_denied', \
            'export/ok', 'export/denied', 'exchanges/check', \
            'runs/permit', 'exchanges/order_permit', 'exchanges/withdraw_permit', 'vault/password', \
            'vault/backup_export') \
        AND (?1 IS NULL OR l.id IN (SELECT value FROM json_each(?1))) \
        AND (?3 IS NULL OR julianday(l.ts) >= julianday(?3)) \
        ORDER BY l.rowid DESC LIMIT ?2",
};

pub(super) const PLUGINS: SetDef = SetDef {
    id: "plugins",
    period: false,
    columns: &[
        text("name", &["plugins.name"]),
        text("version", &["plugins.version"]),
        text("hash", &["plugins.code_hash"]),
        text("enabled", &["plugins.enabled"]),
        text("requests", &["plugins.manifest"]),
        text("used_in", &["project_tasks.plugin_id", "runs.plugin_id"]),
    ],
    // `requests` are the manifest's, as the reference joins them; `used_in` lists the projects whose tasks or runs use
    // the plugin, one per line.
    query: "SELECT pl.id, pl.name, pl.version, pl.code_hash, CASE pl.enabled WHEN 1 THEN 'yes' ELSE 'no' END, \
        CASE WHEN json_valid(pl.manifest) THEN \
            (SELECT group_concat(value, ' ') FROM json_each(pl.manifest, '$.requests')) END, \
        (SELECT group_concat(name, char(10) ORDER BY name) FROM ( \
            SELECT pj.name AS name FROM project_tasks t JOIN projects pj ON pj.id = t.project_id WHERE t.plugin_id = pl.id \
            UNION SELECT pj.name FROM runs r JOIN projects pj ON pj.id = r.project_id WHERE r.plugin_id = pl.id)) \
        FROM plugins pl \
        WHERE (?1 IS NULL OR pl.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY pl.name, pl.version, pl.id LIMIT ?2",
};

/// Settings, own networks, data sources and proxies as `area / name / value` rows. A proxy row holds its note (its
/// address, login and password go out with the profiles that use it).
pub(super) const SETTINGS: SetDef = SetDef {
    id: "settings",
    period: false,
    columns: &[
        text("area", &[]),
        text(
            "name",
            &[
                "app_settings.key",
                "custom_evm_chains.label",
                "chain_sources.chain_key",
                "proxies.scheme",
                "proxies.host",
                "proxies.port",
            ],
        ),
        text(
            "value",
            &[
                "app_settings.value",
                "custom_evm_chains.chain_id",
                "custom_evm_chains.rpc_url",
                "custom_evm_chains.symbol",
                "chain_sources.rpc_url",
                "proxies.note",
            ],
        ),
        secret(
            "service_api_key",
            Reading::ServiceApiKey,
            &["chain_sources.secret_id"],
        ),
    ],
    query: "SELECT row_id, area, name, value, gated FROM ( \
        SELECT 'general/' || s.key AS row_id, 'general' AS area, s.key AS name, s.value AS value, NULL AS gated, \
            1 AS part, s.key AS sort FROM app_settings s \
        UNION ALL SELECT 'network/' || c.id || '/chain_id', 'network', c.label || '.chain_id', c.chain_id, NULL, \
            2, c.label || '1' FROM custom_evm_chains c \
        UNION ALL SELECT 'network/' || c.id || '/rpc_url', 'network', c.label || '.rpc_url', c.rpc_url, NULL, \
            2, c.label || '2' FROM custom_evm_chains c \
        UNION ALL SELECT 'network/' || c.id || '/symbol', 'network', c.label || '.symbol', c.symbol, NULL, \
            2, c.label || '3' FROM custom_evm_chains c \
        UNION ALL SELECT 'source/' || s.id, 'source', s.chain_key || '.rpc_url', s.rpc_url, s.secret_id, \
            3, s.chain_key || ' ' || s.rpc_url FROM chain_sources s \
        UNION ALL SELECT 'proxy/' || x.id, 'proxy', x.scheme || '://' || x.host || ':' || x.port, x.note, NULL, \
            4, x.host || ':' || x.port FROM proxies x) \
        WHERE (?1 IS NULL OR row_id IN (SELECT value FROM json_each(?1))) \
        ORDER BY part, sort, row_id LIMIT ?2",
};

pub(super) const PRICES: SetDef = SetDef {
    id: "prices",
    period: false,
    columns: &[
        text("token", &["prices.asset"]),
        number("price_usd", &["prices.usd_raw", "prices.usd_decimals"]),
        number("change_24h", &["prices.change_24h_bp"]),
        text("updated", &["prices.fetched_at"]),
    ],
    query: "SELECT pr.id, pr.asset, obsyd_decimal(pr.usd_raw, pr.usd_decimals), obsyd_percent(pr.change_24h_bp), \
        pr.fetched_at FROM prices pr \
        WHERE (?1 IS NULL OR pr.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY pr.asset LIMIT ?2",
};

/// A snapshot of all networks together has no network: the cell says `all`.
pub(super) const SNAPSHOTS: SetDef = SetDef {
    id: "snapshots",
    period: false,
    columns: &[
        text("time", &["portfolio_snapshots.ts"]),
        text("network", &["portfolio_snapshots.chain_key"]),
        number(
            "value_usd",
            &[
                "portfolio_snapshots.usd_raw",
                "portfolio_snapshots.usd_decimals",
            ],
        ),
    ],
    query: "SELECT s.id, s.ts, COALESCE(s.chain_key, 'all'), obsyd_decimal(s.usd_raw, s.usd_decimals) \
        FROM portfolio_snapshots s \
        WHERE (?1 IS NULL OR s.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY s.ts, s.chain_key LIMIT ?2",
};
