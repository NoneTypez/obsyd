-- 0015: when an exchange adapter last passed a key check (E09, ADR 0091); NULL until then and after an update.
ALTER TABLE plugins ADD COLUMN tested_at TEXT;
