-- 0007: exchange balances (E04, ADR 0062). The spot assets of each exchange account as of its last read: amounts are
-- digits plus decimals (no floats), the value in USD when the asset's symbol has a stored price. `exchange_reads`
-- keeps when an account was last read and when its last read failed, so a silent exchange shows its age and status.

CREATE TABLE exchange_balances (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    account_id TEXT NOT NULL REFERENCES exchange_accounts (id) ON DELETE CASCADE,
    asset TEXT NOT NULL CHECK (asset <> ''),
    free_raw TEXT NOT NULL CHECK (free_raw <> '' AND free_raw NOT GLOB '*[^0-9]*'),
    free_decimals INTEGER NOT NULL CHECK (free_decimals BETWEEN 0 AND 255),
    locked_raw TEXT NOT NULL CHECK (locked_raw <> '' AND locked_raw NOT GLOB '*[^0-9]*'),
    locked_decimals INTEGER NOT NULL CHECK (locked_decimals BETWEEN 0 AND 255),
    usd_raw TEXT CHECK (usd_raw IS NULL OR (usd_raw <> '' AND usd_raw NOT GLOB '*[^0-9]*')),
    usd_decimals INTEGER CHECK (usd_decimals IS NULL OR usd_decimals BETWEEN 0 AND 255)
        CHECK ((usd_raw IS NULL) = (usd_decimals IS NULL)),
    UNIQUE (account_id, asset)
);

CREATE TABLE exchange_reads (
    account_id TEXT PRIMARY KEY REFERENCES exchange_accounts (id) ON DELETE CASCADE,
    read_at TEXT
        CHECK (read_at IS NULL OR read_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    failed_at TEXT
        CHECK (failed_at IS NULL OR failed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    CHECK (read_at IS NOT NULL OR failed_at IS NOT NULL)
);
