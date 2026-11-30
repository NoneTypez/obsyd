-- 0016: the attempt a line's target was on when the line was written (L02, ADR 0095); NULL for a line about the
-- whole run, a target that never started and every line written before.
ALTER TABLE run_events ADD COLUMN attempt INTEGER;
