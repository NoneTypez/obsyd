//! Fields of the database that no export column holds, each with its reason (criterion 2 of O01, ADR 0033).
//! A field that carries real information but has no column in the frozen reference waits for Q43.

const SERVICE_ID: &str = "service id: it names the row for a selection, it is not data";
const SERVICE_TIME: &str =
    "service time of the record, not data the person entered or the chain returned";
const SEALED: &str = "encrypted record: its value goes out only through a gated column, by its id";
const NO_COLUMN: &str = "no column in the frozen reference yet (Q43)";
const PROXY_CHECK: &str = "the last check of a proxy: the core's own reading, shown on the screen, no column in the reference (P05)";
const ADDED_UP: &str =
    "the trading and the funding account of one asset are added up into one row (E10, Q83)";

const TOKEN_CACHE: &str = "what a found token is and where it was found (N09): a cache of the chain's own answers; \
    the balances set holds the amounts";

/// `(table, fields, reason)`.
pub const EXCLUDED: &[(&str, &[&str], &str)] = &[
    (
        "token_meta",
        &[
            "id",
            "chain_key",
            "token",
            "symbol",
            "decimals",
            "program",
            "hidden",
            "found_at",
        ],
        TOKEN_CACHE,
    ),
    (
        "wallet_tokens",
        &["id", "wallet_id", "chain_key", "token", "found_at"],
        TOKEN_CACHE,
    ),
    (
        "secrets",
        &["id", "kind", "nonce", "ciphertext", "created_at"],
        SEALED,
    ),
    ("profile_groups", &["id"], SERVICE_ID),
    ("proxies", &["id"], SERVICE_ID),
    ("profiles", &["id"], SERVICE_ID),
    ("profile_accounts", &["id"], SERVICE_ID),
    ("wallets", &["id"], SERVICE_ID),
    ("exchange_accounts", &["id"], SERVICE_ID),
    ("wallet_exchange_addresses", &["id"], SERVICE_ID),
    ("exchange_balances", &["id"], SERVICE_ID),
    ("exchange_balances", &["wallet"], ADDED_UP),
    (
        "proxies",
        &["check_state", "reply_ms", "checked_at"],
        PROXY_CHECK,
    ),
    ("activity_log", &["id"], SERVICE_ID),
    ("custom_evm_chains", &["id"], SERVICE_ID),
    ("chain_sources", &["id"], SERVICE_ID),
    ("balances", &["id"], SERVICE_ID),
    ("transactions", &["id"], SERVICE_ID),
    ("prices", &["id"], SERVICE_ID),
    ("portfolio_snapshots", &["id"], SERVICE_ID),
    ("plugins", &["id"], SERVICE_ID),
    ("projects", &["id"], SERVICE_ID),
    ("project_networks", &["id"], SERVICE_ID),
    ("project_tasks", &["id"], SERVICE_ID),
    ("run_items", &["id"], SERVICE_ID),
    ("run_events", &["id"], SERVICE_ID),
    ("task_completions", &["id"], SERVICE_ID),
    ("profile_groups", &["created_at"], SERVICE_TIME),
    ("proxies", &["created_at"], SERVICE_TIME),
    ("profiles", &["created_at"], SERVICE_TIME),
    ("profile_accounts", &["created_at"], SERVICE_TIME),
    ("wallets", &["created_at"], SERVICE_TIME),
    ("exchange_accounts", &["created_at"], SERVICE_TIME),
    ("wallet_exchange_addresses", &["created_at"], SERVICE_TIME),
    ("app_settings", &["updated_at"], SERVICE_TIME),
    ("custom_evm_chains", &["created_at"], SERVICE_TIME),
    ("chain_sources", &["created_at"], SERVICE_TIME),
    ("plugins", &["created_at"], SERVICE_TIME),
    ("projects", &["created_at"], SERVICE_TIME),
    ("runs", &["created_at"], SERVICE_TIME),
    ("wallets", &["origin"], NO_COLUMN),
    ("projects", &["description"], NO_COLUMN),
    (
        "runs",
        &["deadline", "approved_at", "actions_done", "stop_reason"],
        NO_COLUMN,
    ),
    (
        "run_allowlist",
        &["id", "run_id", "kind", "chain_key", "address"],
        "the permit of a run (RN01a): no data set of the reference holds it; RN02 shows it with the run",
    ),
    ("run_items", &["error"], NO_COLUMN),
    (
        "run_items",
        &["steps_done", "actions"],
        "the progress of a target (RN01b): the reference export has targets, done and failed only (Q43)",
    ),
    (
        "run_items",
        &["attempts"],
        "the attempts of a target now: the run log gives each line's own (`run_events.attempt`, L02)",
    ),
    (
        "runs",
        &["retry_of"],
        "the run a retry repeats (RN01b): no column in the frozen reference yet (Q43)",
    ),
    ("task_completions", &["wallet_id", "run_id"], NO_COLUMN),
    (
        "plugins",
        &["key"],
        "the manifest's id (PL02): the plugin is named by `name` and `version`",
    ),
    ("plugins", &["updated_at"], SERVICE_TIME),
    ("plugins", &["tested_at"], SERVICE_TIME),
    (
        "runs",
        &["plugin_hash"],
        "the code hash of the version a run is pinned to (PL02): the export names the plugin's version",
    ),
];
