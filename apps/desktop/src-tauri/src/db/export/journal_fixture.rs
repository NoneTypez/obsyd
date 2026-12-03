//! The journal of the export tests of L02 (`commands/export/tests_log_file.rs`): a run of a project with lines of
//! the journal and one signature line, a profile account whose password is a vault record, and audit records of
//! the five kinds and of another. SQL stays in `db` (`tests/architecture.rs`).

use crate::db::{Database, DbError};
use crate::vault::SecretId;

const ROWS: &str = "
INSERT INTO projects (id, name, description, status, notes, created_at) VALUES
    ('00000000-0000-4000-8000-0000000000a1', 'Nebula L2', '', 'active', '', '2026-11-01T00:00:00Z');
INSERT INTO plugins (id, key, name, version, code_hash, enabled, manifest) VALUES
    ('00000000-0000-4000-8000-0000000000a2', 'claim', 'claim', '1.0.0', 'abc', 1, '{}');
INSERT INTO runs (id, project_id, plugin_id, status, max_usd_raw, max_usd_decimals, max_actions, spent_usd_raw,
    spent_usd_decimals, started_at) VALUES
    ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2', 'running', '300', 0, 100, '0', 0, '2026-11-01T00:00:00Z');
INSERT INTO run_items (id, run_id, profile_id, wallet_id, status, attempts, error) VALUES
    ('00000000-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-0000000000a3', NULL, (SELECT id FROM wallets LIMIT 1), 'failed', 4, 'nonce');
INSERT INTO run_events (id, run_id, item_id, ts, level, step, message, attempt) VALUES
    ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', NULL, '2026-11-01T00:00:00Z', 'info', 'run', 'start; limit=300; actions=100; hours=6', NULL),
    ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4', '2026-11-19T21:30:00Z', 'warn', 'claim', 'retry; n=2; err=gas', 2),
    ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4', '2026-11-19T21:31:00Z', 'error', 'sign', 'failedItem; err=nonce', 4),
    ('00000000-0000-4000-8000-0000000000b4', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4', '2026-11-19T21:32:00Z', 'info', 'sign', 'signed; kind=message; cost=0', 4);
";

const PEOPLE: &str = "
INSERT INTO profiles (id, label, created_at) VALUES
    ('00000000-0000-4000-8000-0000000000a5', 'Farm 007', '2026-11-01T00:00:00Z');
INSERT INTO activity_log (id, ts, category, action, details) VALUES
    ('00000000-0000-4000-8000-0000000000c1', '2026-11-19T20:00:00.000Z', 'wallets', 'reveal_key',
     'wallet=' || (SELECT id FROM wallets LIMIT 1)),
    ('00000000-0000-4000-8000-0000000000c2', '2026-11-19T20:05:00.000Z', 'profiles', 'reveal_secret',
     'account=00000000-0000-4000-8000-0000000000a6; kind=email'),
    ('00000000-0000-4000-8000-0000000000c3', '2026-11-01T20:05:00.000Z', 'profiles', 'reveal_denied',
     'account=00000000-0000-4000-8000-0000000000a6; kind=email'),
    ('00000000-0000-4000-8000-0000000000c4', '2026-11-19T20:06:00.000Z', 'profiles', 'create', 'count=1'),
    ('00000000-0000-4000-8000-0000000000c5', '2026-11-19T20:07:00.000Z', 'settings', 'reveal_key',
     'network=evm:1; key=yes');
";

const ACCOUNT: &str = "INSERT INTO profile_accounts (id, profile_id, kind, login, secret_id) VALUES \
    ('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-0000000000a5', 'email', \
     'farm007@example.org', ?1)";

/// Writes the journal into a database that holds one wallet; `secret` is the account's stored password.
pub fn journal_rows(database: &Database, secret: SecretId) -> Result<(), DbError> {
    database.with(|conn| {
        conn.execute_batch(ROWS)?;
        conn.execute_batch(PEOPLE)?;
        conn.execute(ACCOUNT, [secret.0])?;
        Ok(())
    })
}
