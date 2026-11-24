-- Exchange balances by account (E10, ADR 0068). OKX and KuCoin keep a funding account apart from the trading one:
-- a withdrawal pays only from funding and a deposit from a wallet lands there, while orders use trading. A row now
-- says which of the two it belongs to, and one asset has one row per account. Rows of 0007-0008 are of trading.

CREATE TABLE exchange_balances_new (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    account_id TEXT NOT NULL REFERENCES exchange_accounts (id) ON DELETE CASCADE,
    wallet TEXT NOT NULL DEFAULT 'trading' CHECK (wallet IN ('trading', 'funding')),
    asset TEXT NOT NULL CHECK (asset <> ''),
    free_raw TEXT NOT NULL CHECK (free_raw <> '' AND free_raw NOT GLOB '*[^0-9]*'),
    free_decimals INTEGER NOT NULL CHECK (free_decimals BETWEEN 0 AND 255),
    locked_raw TEXT NOT NULL CHECK (locked_raw <> '' AND locked_raw NOT GLOB '*[^0-9]*'),
    locked_decimals INTEGER NOT NULL CHECK (locked_decimals BETWEEN 0 AND 255),
    usd_raw TEXT CHECK (usd_raw IS NULL OR (usd_raw <> '' AND usd_raw NOT GLOB '*[^0-9]*')),
    usd_decimals INTEGER CHECK (usd_decimals IS NULL OR usd_decimals BETWEEN 0 AND 255)
        CHECK ((usd_raw IS NULL) = (usd_decimals IS NULL)),
    UNIQUE (account_id, wallet, asset)
);

INSERT INTO exchange_balances_new
    (id, account_id, wallet, asset, free_raw, free_decimals, locked_raw, locked_decimals, usd_raw, usd_decimals)
SELECT id, account_id, 'trading', asset, free_raw, free_decimals, locked_raw, locked_decimals, usd_raw, usd_decimals
FROM exchange_balances;

DROP TABLE exchange_balances;
ALTER TABLE exchange_balances_new RENAME TO exchange_balances;
