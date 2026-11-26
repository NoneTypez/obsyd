-- The last check of a proxy (P05, ADR 0072): whether it carried a request and how fast. NULL is «not checked»;
-- a working proxy has its reply time, one that did not answer has none. The check is the core's, never the window's.

ALTER TABLE proxies ADD COLUMN check_state TEXT
    CHECK (check_state IS NULL OR check_state IN ('ok', 'fail'));
ALTER TABLE proxies ADD COLUMN reply_ms INTEGER
    CHECK (reply_ms IS NULL OR (check_state = 'ok' AND reply_ms BETWEEN 1 AND 600000));
ALTER TABLE proxies ADD COLUMN checked_at TEXT
    CHECK ((checked_at IS NULL) = (check_state IS NULL))
    CHECK (checked_at IS NULL OR checked_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z');
