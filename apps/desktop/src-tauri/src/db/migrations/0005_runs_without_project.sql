-- 0005: a run may have no project (W07, ADR 0052, Q65 A): a single transfer from the wallets screen is a run of one
-- action that no project started. SQLite changes a column only by rebuilding the table; the runner runs this with
-- foreign keys off and checks them before the commit, so the rows of run_items, run_events, run_allowlist and
-- task_completions keep pointing to the same ids.

CREATE TABLE runs_new (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    project_id TEXT REFERENCES projects (id) ON DELETE RESTRICT,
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
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    stop_reason TEXT CHECK (stop_reason IS NULL OR stop_reason <> '')
);

INSERT INTO runs_new (id, project_id, plugin_id, status, max_usd_raw, max_usd_decimals, max_actions, deadline,
                      spent_usd_raw, spent_usd_decimals, actions_done, approved_at, started_at, finished_at,
                      created_at, stop_reason)
SELECT id, project_id, plugin_id, status, max_usd_raw, max_usd_decimals, max_actions, deadline,
       spent_usd_raw, spent_usd_decimals, actions_done, approved_at, started_at, finished_at,
       created_at, stop_reason
FROM runs;

DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;

CREATE INDEX runs_project ON runs (project_id);
CREATE INDEX runs_status ON runs (status);
