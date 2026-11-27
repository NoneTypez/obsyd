-- 0014: installed plugins (PL02, ADR 0082). A plugin is one row per id of its manifest (`key`): installing the same
-- id again is an update of that row (new version, hash and manifest). A plugin is off until the person turns it on
-- (ADR 0020). `updated_at` is NULL until the first update. A run names the version it runs by its whole code hash,
-- so a run that started keeps its version while a newer one is installed. The runner runs this with foreign keys
-- off, so the tasks and runs that point to a plugin keep pointing to the same id.

CREATE TABLE plugins_new (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    key TEXT NOT NULL UNIQUE
        CHECK (length(key) BETWEEN 1 AND 64 AND key GLOB '[a-z0-9]*' AND key NOT GLOB '*[^a-z0-9-]*'),
    name TEXT NOT NULL CHECK (name <> ''),
    version TEXT NOT NULL CHECK (version <> ''),
    code_hash TEXT NOT NULL CHECK (code_hash <> ''),
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    manifest TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z'),
    updated_at TEXT
        CHECK (updated_at IS NULL OR updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z')
);

-- Rows before 0014 came from no install (no plugin could be installed): their id stands for the manifest's.
INSERT INTO plugins_new (id, key, name, version, code_hash, enabled, manifest, created_at)
SELECT id, lower(id), name, version, code_hash, enabled, manifest, created_at FROM plugins;

DROP TABLE plugins;
ALTER TABLE plugins_new RENAME TO plugins;

ALTER TABLE runs ADD COLUMN plugin_hash TEXT
    CHECK (plugin_hash IS NULL OR (length(plugin_hash) = 64 AND plugin_hash NOT GLOB '*[^0-9a-f]*'));
