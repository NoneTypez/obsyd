-- Deposit addresses with a source (E05, ADR 0063). A row binds a wallet to an exchange account in one network;
-- the address may wait (NULL) until it is entered by hand, read from a CSV file or pulled through the exchange's
-- API, and every address says which of the three it came from. One address still belongs to one wallet:
-- UNIQUE (network, address) stays, and NULL addresses do not collide. Rows of 0001-0007 were entered by hand.

CREATE TABLE wallet_exchange_addresses_new (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    wallet_id TEXT NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
    exchange_account_id TEXT NOT NULL REFERENCES exchange_accounts (id) ON DELETE CASCADE,
    network TEXT NOT NULL CHECK (network <> ''),
    address TEXT CHECK (address <> ''),
    memo TEXT,
    source TEXT CHECK (source IN ('manual', 'csv', 'api')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    CHECK ((address IS NULL) = (source IS NULL)),
    CHECK (address IS NOT NULL OR memo IS NULL),
    UNIQUE (network, address),
    UNIQUE (wallet_id, exchange_account_id, network)
);

INSERT INTO wallet_exchange_addresses_new
    (id, wallet_id, exchange_account_id, network, address, memo, source, created_at)
SELECT id, wallet_id, exchange_account_id, network, address, memo, 'manual', created_at
FROM wallet_exchange_addresses;

DROP TABLE wallet_exchange_addresses;
ALTER TABLE wallet_exchange_addresses_new RENAME TO wallet_exchange_addresses;

CREATE INDEX wallet_exchange_addresses_account ON wallet_exchange_addresses (exchange_account_id);
