-- 0001: secrets, profiles, proxies, wallets, exchange accounts, settings, journal (ADR 0009, 0026).
-- Rules: ids are UUID text (the one exception is secrets.id, ADR 0026); times are ISO UTC;
-- money is a digit string plus a scale, never a float; plain tables hold no secret, only secret_id.

-- Encrypted records of the vault (K01). Only the vault module reads the ciphertext.
CREATE TABLE secrets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind INTEGER NOT NULL CHECK (kind BETWEEN 1 AND 6),
    nonce BLOB NOT NULL CHECK (length(nonce) = 12),
    ciphertext BLOB NOT NULL CHECK (length(ciphertext) >= 16),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

CREATE TABLE profile_groups (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    name TEXT NOT NULL UNIQUE CHECK (name <> ''),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

CREATE TABLE proxies (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    scheme TEXT NOT NULL CHECK (scheme <> ''),
    host TEXT NOT NULL CHECK (host <> ''),
    port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
    login TEXT,
    secret_id INTEGER REFERENCES secrets (id) ON DELETE RESTRICT,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

CREATE TABLE profiles (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    label TEXT NOT NULL CHECK (label <> ''),
    group_id TEXT REFERENCES profile_groups (id) ON DELETE SET NULL,
    proxy_id TEXT REFERENCES proxies (id) ON DELETE SET NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);
CREATE INDEX profiles_group ON profiles (group_id);
CREATE INDEX profiles_proxy ON profiles (proxy_id);

CREATE TABLE profile_accounts (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('twitter', 'discord', 'telegram', 'github', 'email', 'phone', 'other')),
    login TEXT NOT NULL,
    secret_id INTEGER REFERENCES secrets (id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (profile_id, kind, login)
);

-- A profile has at most one wallet per network; a wallet may exist without a profile (a generated pool).
-- SQLite treats NULLs as distinct, so the pool may hold many wallets of one network.
-- Deleting a profile never deletes keys (SET NULL); a secret that a wallet uses cannot be deleted (RESTRICT).
-- Addresses are compared byte for byte; the network module hands in the canonical form (Q29).
CREATE TABLE wallets (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    profile_id TEXT REFERENCES profiles (id) ON DELETE SET NULL,
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    address TEXT NOT NULL CHECK (address <> ''),
    secret_id INTEGER NOT NULL REFERENCES secrets (id) ON DELETE RESTRICT,
    origin TEXT NOT NULL CHECK (origin IN ('generated', 'imported')),
    label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (profile_id, chain_key),
    UNIQUE (chain_key, address)
);
CREATE INDEX wallets_secret ON wallets (secret_id);

-- Main account or sub-account; a sub-account has a main parent of the same exchange (triggers below).
CREATE TABLE exchange_accounts (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    exchange TEXT NOT NULL CHECK (exchange <> ''),
    kind TEXT NOT NULL CHECK (kind IN ('main', 'sub')),
    parent_id TEXT REFERENCES exchange_accounts (id) ON DELETE RESTRICT,
    label TEXT NOT NULL,
    external_id TEXT,
    secret_id INTEGER REFERENCES secrets (id) ON DELETE RESTRICT,
    permissions TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    CHECK ((kind = 'main' AND parent_id IS NULL) OR (kind = 'sub' AND parent_id IS NOT NULL)),
    UNIQUE (exchange, external_id)
);

CREATE TRIGGER exchange_accounts_parent_insert BEFORE INSERT ON exchange_accounts
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'the parent of a sub-account must be a main account of the same exchange')
    WHERE NOT EXISTS (
        SELECT 1 FROM exchange_accounts
        WHERE id = NEW.parent_id AND kind = 'main' AND exchange = NEW.exchange
    );
END;

CREATE TRIGGER exchange_accounts_parent_update BEFORE UPDATE OF parent_id, exchange, kind ON exchange_accounts
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'the parent of a sub-account must be a main account of the same exchange')
    WHERE NOT EXISTS (
        SELECT 1 FROM exchange_accounts
        WHERE id = NEW.parent_id AND kind = 'main' AND exchange = NEW.exchange
    );
END;

-- ADR 0009 rule 2: a deposit address belongs to one wallet. The memo does not make a shared address legal,
-- so uniqueness is (network, address) and ignores it.
CREATE TABLE wallet_exchange_addresses (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    wallet_id TEXT NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
    exchange_account_id TEXT NOT NULL REFERENCES exchange_accounts (id) ON DELETE CASCADE,
    network TEXT NOT NULL CHECK (network <> ''),
    address TEXT NOT NULL CHECK (address <> ''),
    memo TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (network, address),
    UNIQUE (wallet_id, exchange_account_id, network)
);
CREATE INDEX wallet_exchange_addresses_account ON wallet_exchange_addresses (exchange_account_id);

-- Non-secret settings. Never put a secret here.
CREATE TABLE app_settings (
    key TEXT PRIMARY KEY CHECK (key <> ''),
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

-- The audit of sensitive actions. The details never hold a secret, an address list or a key.
CREATE TABLE activity_log (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (ts GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    category TEXT NOT NULL CHECK (category <> ''),
    action TEXT NOT NULL CHECK (action <> ''),
    details TEXT NOT NULL DEFAULT ''
);
CREATE INDEX activity_log_ts ON activity_log (ts);
