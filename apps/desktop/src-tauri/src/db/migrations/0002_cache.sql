-- 0002: custom networks, data sources and the data cache (ADR 0008, 0009, 0016).
-- Money is `<name>_raw` (digits) plus `<name>_decimals`; the 24-hour change is whole basis points. No floats.

CREATE TABLE custom_evm_chains (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    label TEXT NOT NULL CHECK (label <> ''),
    chain_id INTEGER NOT NULL UNIQUE CHECK (chain_id > 0),
    rpc_url TEXT NOT NULL CHECK (rpc_url <> ''),
    symbol TEXT NOT NULL CHECK (symbol <> ''),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

CREATE TABLE chain_sources (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    rpc_url TEXT NOT NULL CHECK (rpc_url <> ''),
    secret_id INTEGER REFERENCES secrets (id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (chain_key, rpc_url)
);

CREATE TABLE balances (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    wallet_id TEXT NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    asset TEXT NOT NULL CHECK (asset <> ''),
    amount_raw TEXT NOT NULL CHECK (amount_raw <> '' AND amount_raw NOT GLOB '*[^0-9]*'),
    amount_decimals INTEGER NOT NULL CHECK (amount_decimals BETWEEN 0 AND 255),
    usd_raw TEXT CHECK (usd_raw IS NULL OR (usd_raw <> '' AND usd_raw NOT GLOB '*[^0-9]*')),
    usd_decimals INTEGER CHECK (usd_decimals IS NULL OR usd_decimals BETWEEN 0 AND 255)
        CHECK ((usd_raw IS NULL) = (usd_decimals IS NULL)),
    fetched_at TEXT NOT NULL
        CHECK (fetched_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (wallet_id, chain_key, asset)
);

CREATE TABLE transactions (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    wallet_id TEXT NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    hash TEXT NOT NULL CHECK (hash <> ''),
    direction TEXT NOT NULL CHECK (direction <> ''),
    asset TEXT NOT NULL CHECK (asset <> ''),
    amount_raw TEXT NOT NULL CHECK (amount_raw <> '' AND amount_raw NOT GLOB '*[^0-9]*'),
    amount_decimals INTEGER NOT NULL CHECK (amount_decimals BETWEEN 0 AND 255),
    fee_raw TEXT CHECK (fee_raw IS NULL OR (fee_raw <> '' AND fee_raw NOT GLOB '*[^0-9]*')),
    fee_decimals INTEGER CHECK (fee_decimals IS NULL OR fee_decimals BETWEEN 0 AND 255)
        CHECK ((fee_raw IS NULL) = (fee_decimals IS NULL)),
    status TEXT NOT NULL CHECK (status <> ''),
    ts TEXT NOT NULL
        CHECK (ts GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (wallet_id, chain_key, hash, asset, direction)
);
CREATE INDEX transactions_wallet_ts ON transactions (wallet_id, ts);

CREATE TABLE prices (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    asset TEXT NOT NULL UNIQUE CHECK (asset <> ''),
    usd_raw TEXT NOT NULL CHECK (usd_raw <> '' AND usd_raw NOT GLOB '*[^0-9]*'),
    usd_decimals INTEGER NOT NULL CHECK (usd_decimals BETWEEN 0 AND 255),
    change_24h_bp INTEGER,
    fetched_at TEXT NOT NULL
        CHECK (fetched_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

-- chain_key NULL means all networks together.
CREATE TABLE portfolio_snapshots (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    chain_key TEXT CHECK (chain_key IS NULL OR chain_key <> ''),
    usd_raw TEXT NOT NULL CHECK (usd_raw <> '' AND usd_raw NOT GLOB '*[^0-9]*'),
    usd_decimals INTEGER NOT NULL CHECK (usd_decimals BETWEEN 0 AND 255),
    ts TEXT NOT NULL
        CHECK (ts GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);
CREATE INDEX portfolio_snapshots_ts ON portfolio_snapshots (chain_key, ts);
