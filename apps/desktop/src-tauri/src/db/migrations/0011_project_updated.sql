-- The time of the last edit of a project (J01, ADR 0074). NULL until the first edit: SQLite does not allow an
-- expression as the default of an added column. The list shows the latest of creation, edit and task mark.

ALTER TABLE projects ADD COLUMN updated_at TEXT
    CHECK (updated_at IS NULL OR updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z');
