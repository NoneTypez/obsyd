-- 0017: every token of a wallet (N09, ADR 0098). `token_meta` caches what a token is, once and for good: its
-- symbol and decimals as the chain or the token's own contract reported them, and the person's choice to show or
-- hide it (`hidden` NULL = by the spam rule); `program` marks a Solana mint of the Token-2022 program, whose
-- accounts a refresh asks for apart. `wallet_tokens` lists the tokens found on a wallet outside the
-- short list of `tokens.json`; the balance refresh reads them. `token` is the network's own name of the token: an
-- EIP-55 contract, a Solana mint, a bounceable TON master, a long Sui coin type.

CREATE TABLE token_meta (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    token TEXT NOT NULL CHECK (token <> ''),
    symbol TEXT CHECK (symbol IS NULL OR symbol <> ''),
    decimals INTEGER NOT NULL CHECK (decimals BETWEEN 0 AND 255),
    program TEXT CHECK (program IS NULL OR program = 'token2022'),
    hidden INTEGER CHECK (hidden IS NULL OR hidden IN (0, 1)),
    found_at TEXT NOT NULL
        CHECK (found_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (chain_key, token)
);

CREATE TABLE wallet_tokens (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    wallet_id TEXT NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    token TEXT NOT NULL CHECK (token <> ''),
    found_at TEXT NOT NULL
        CHECK (found_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (wallet_id, chain_key, token)
);
CREATE INDEX wallet_tokens_chain ON wallet_tokens (chain_key);
