-- 0003: plugins, projects, tasks and runs (ADR 0005, 0006, 0009).
-- Statuses and log levels are free text on purpose: the runs module (RN01a) and the log (L01) define them;
-- a CHECK now would mean rebuilding the table later. Limits are nullable here; the runs module requires them.

CREATE TABLE plugins (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    name TEXT NOT NULL CHECK (name <> ''),
    version TEXT NOT NULL CHECK (version <> ''),
    code_hash TEXT NOT NULL CHECK (code_hash <> ''),
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    manifest TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    UNIQUE (name, version)
);

CREATE TABLE projects (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    name TEXT NOT NULL CHECK (name <> ''),
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status <> ''),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

CREATE TABLE project_networks (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    chain_key TEXT NOT NULL CHECK (chain_key <> ''),
    UNIQUE (project_id, chain_key)
);

CREATE TABLE project_tasks (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    label TEXT NOT NULL CHECK (label <> ''),
    order_index INTEGER NOT NULL CHECK (order_index >= 0),
    plugin_id TEXT REFERENCES plugins (id) ON DELETE SET NULL,
    UNIQUE (project_id, order_index)
);

-- A project that has runs cannot be deleted (RESTRICT): the history stays.
CREATE TABLE runs (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE RESTRICT,
    plugin_id TEXT REFERENCES plugins (id) ON DELETE SET NULL,
    status TEXT NOT NULL CHECK (status <> ''),
    max_usd_raw TEXT CHECK (max_usd_raw IS NULL OR (max_usd_raw <> '' AND max_usd_raw NOT GLOB '*[^0-9]*')),
    max_usd_decimals INTEGER CHECK (max_usd_decimals IS NULL OR max_usd_decimals BETWEEN 0 AND 255)
        CHECK ((max_usd_raw IS NULL) = (max_usd_decimals IS NULL)),
    max_actions INTEGER CHECK (max_actions IS NULL OR max_actions > 0),
    deadline TEXT
        CHECK (deadline IS NULL OR deadline GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    spent_usd_raw TEXT CHECK (spent_usd_raw IS NULL OR (spent_usd_raw <> '' AND spent_usd_raw NOT GLOB '*[^0-9]*')),
    spent_usd_decimals INTEGER CHECK (spent_usd_decimals IS NULL OR spent_usd_decimals BETWEEN 0 AND 255)
        CHECK ((spent_usd_raw IS NULL) = (spent_usd_decimals IS NULL)),
    actions_done INTEGER NOT NULL DEFAULT 0 CHECK (actions_done >= 0),
    approved_at TEXT
        CHECK (approved_at IS NULL OR approved_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    started_at TEXT
        CHECK (started_at IS NULL OR started_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    finished_at TEXT
        CHECK (finished_at IS NULL OR finished_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);
CREATE INDEX runs_project ON runs (project_id);

-- An item is one profile or one wallet of a run; it goes away with its subject.
CREATE TABLE run_items (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
    profile_id TEXT REFERENCES profiles (id) ON DELETE CASCADE,
    wallet_id TEXT REFERENCES wallets (id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status <> ''),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    error TEXT,
    CHECK (profile_id IS NOT NULL OR wallet_id IS NOT NULL)
);
CREATE INDEX run_items_run ON run_items (run_id);

CREATE TABLE run_events (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
    item_id TEXT REFERENCES run_items (id) ON DELETE CASCADE,
    ts TEXT NOT NULL
        CHECK (ts GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    level TEXT NOT NULL CHECK (level <> ''),
    step TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT ''
);
CREATE INDEX run_events_run_ts ON run_events (run_id, ts);

CREATE TABLE task_completions (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    task_id TEXT NOT NULL REFERENCES project_tasks (id) ON DELETE CASCADE,
    profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
    wallet_id TEXT REFERENCES wallets (id) ON DELETE SET NULL,
    run_id TEXT REFERENCES runs (id) ON DELETE SET NULL,
    completed_at TEXT NOT NULL
        CHECK (completed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);
-- One completion per task and profile (and wallet): NULL wallets would be distinct, so they are folded to ''.
CREATE UNIQUE INDEX task_completions_unique ON task_completions (task_id, profile_id, COALESCE(wallet_id, ''));
CREATE INDEX task_completions_project ON task_completions (project_id);
