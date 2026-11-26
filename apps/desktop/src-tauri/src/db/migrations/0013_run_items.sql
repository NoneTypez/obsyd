-- 0013: the items of a run (RN01b, ADR 0078). An item is one target of a run (a profile or a wallet) with the
-- statuses of the reference (`rn.item.*`), its attempts, the steps it finished, the signatures it was given and
-- the word of its error (never a free text: the runs module writes only words of its own list). A retry is a new
-- run that points to the run it retries. The runner runs this with foreign keys off, so the events keep pointing
-- to the same item ids.

CREATE TABLE run_items_new (
    id TEXT PRIMARY KEY CHECK (length(id) = 36),
    run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
    profile_id TEXT REFERENCES profiles (id) ON DELETE CASCADE,
    wallet_id TEXT REFERENCES wallets (id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed', 'stopped')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    steps_done INTEGER NOT NULL DEFAULT 0 CHECK (steps_done >= 0),
    actions INTEGER NOT NULL DEFAULT 0 CHECK (actions >= 0),
    error TEXT CHECK (error IS NULL OR (error <> '' AND length(error) <= 32 AND error NOT GLOB '*[^a-z0-9_]*')),
    CHECK (profile_id IS NOT NULL OR wallet_id IS NOT NULL)
);

-- Before 0013 every item stayed `queued`: an item of a finished run did what its run did (`done`), or did not
-- start; an item of a running run waits as before. An error that is not a word becomes `other`.
INSERT INTO run_items_new (id, run_id, profile_id, wallet_id, status, attempts, error)
SELECT i.id, i.run_id, i.profile_id, i.wallet_id,
       CASE
           WHEN i.status IN ('running', 'done', 'failed', 'stopped') THEN i.status
           WHEN r.status = 'running' THEN 'queued'
           WHEN r.status = 'done' THEN 'done'
           ELSE 'stopped'
       END,
       i.attempts,
       CASE
           WHEN i.error IS NULL THEN NULL
           WHEN i.error <> '' AND length(i.error) <= 32 AND i.error NOT GLOB '*[^a-z0-9_]*' THEN i.error
           ELSE 'other'
       END
FROM run_items i JOIN runs r ON r.id = i.run_id;

DROP TABLE run_items;
ALTER TABLE run_items_new RENAME TO run_items;

CREATE INDEX run_items_run ON run_items (run_id);
CREATE INDEX run_items_wallet ON run_items (wallet_id);
CREATE INDEX run_items_profile ON run_items (profile_id);

ALTER TABLE runs ADD COLUMN retry_of TEXT REFERENCES runs (id) ON DELETE SET NULL;
