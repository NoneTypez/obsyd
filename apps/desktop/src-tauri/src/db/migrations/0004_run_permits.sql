-- 0004: the permit of a run (RN01a, ADR 0051): why a run stopped, and the addresses it may send to or call.
-- The wallets of a run are its `run_items` (RN01b adds their statuses and attempts).

ALTER TABLE runs ADD COLUMN stop_reason TEXT CHECK (stop_reason IS NULL OR stop_reason <> '');

-- One address once per kind and network; addresses in their canonical form (EIP-55 for EVM, Q29).
CREATE TABLE run_allowlist (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('recipient', 'contract')),
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    address TEXT NOT NULL CHECK (address <> ''),
    UNIQUE (run_id, kind, chain_key, address)
);
CREATE INDEX run_allowlist_run ON run_allowlist (run_id);
CREATE INDEX runs_status ON runs (status);
