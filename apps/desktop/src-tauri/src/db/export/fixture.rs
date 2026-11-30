//! One fictional database for the export tests: a row or two in every table. No real address, key or account.

use crate::db::Database;
use crate::db::test_support::memory_database;

/// A fixed id: `id(7)` is `00000000-0000-0000-0000-000000000007`.
pub fn id(n: u32) -> String {
    format!("00000000-0000-0000-0000-{n:012}")
}

const PEOPLE: &str = "
INSERT INTO secrets (id, kind, nonce, ciphertext) VALUES
    (1, 1, zeroblob(12), zeroblob(48)), (2, 1, zeroblob(12), zeroblob(48)), (3, 1, zeroblob(12), zeroblob(48)),
    (4, 4, zeroblob(12), zeroblob(48)), (5, 5, zeroblob(12), zeroblob(48)), (6, 3, zeroblob(12), zeroblob(48)),
    (7, 6, zeroblob(12), zeroblob(48));
INSERT INTO profile_groups (id, name) VALUES ('00000000-0000-0000-0000-000000000001', 'Farm A');
INSERT INTO proxies (id, scheme, host, port, login, secret_id, note) VALUES
    ('00000000-0000-0000-0000-000000000002', 'socks5', '10.0.0.1', 1080, 'user1', 5, 'main proxy');
INSERT INTO profiles (id, label, group_id, proxy_id, notes, created_at) VALUES
    ('00000000-0000-0000-0000-000000000003', 'Alpha', '00000000-0000-0000-0000-000000000001',
     '00000000-0000-0000-0000-000000000002', 'first, \"quoted\"', '2026-11-01T00:00:00.000Z'),
    ('00000000-0000-0000-0000-000000000004', 'Beta', NULL, NULL, '', '2026-11-02T00:00:00.000Z');
INSERT INTO profile_accounts (id, profile_id, kind, login, secret_id) VALUES
    ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000003', 'twitter', '@alpha', 4),
    ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000003', 'discord', 'alpha#1', NULL);
INSERT INTO wallets (id, profile_id, chain_key, address, secret_id, origin, label, created_at) VALUES
    ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000003', 'ethereum', '0xaaa1',
     1, 'generated', 'Main', '2026-11-01T00:00:01.000Z'),
    ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000003', 'base', '0xbbb2',
     2, 'imported', '', '2026-11-01T00:00:02.000Z'),
    ('00000000-0000-0000-0000-000000000012', NULL, 'solana', 'So1ccc3', 3, 'generated', 'Pool',
     '2026-11-01T00:00:03.000Z');
INSERT INTO balances (id, wallet_id, chain_key, asset, amount_raw, amount_decimals, usd_raw, usd_decimals, fetched_at)
VALUES
    ('00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000000010', 'ethereum', 'ETH',
     '1500000000000000000', 18, '300000', 2, '2026-11-10T10:00:00Z'),
    ('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000010', 'ethereum', 'USDC',
     '2500000', 6, '2500', 3, '2026-11-10T11:00:00Z'),
    ('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000011', 'base', 'ETH',
     '1', 18, NULL, NULL, '2026-11-09T09:00:00Z');
INSERT INTO prices (id, asset, usd_raw, usd_decimals, change_24h_bp, fetched_at) VALUES
    ('00000000-0000-0000-0000-000000000030', 'ETH', '200000', 2, -125, '2026-11-10T10:00:00Z'),
    ('00000000-0000-0000-0000-000000000031', 'USDC', '100', 2, NULL, '2026-11-10T10:00:00Z');
INSERT INTO transactions (id, wallet_id, chain_key, hash, direction, asset, amount_raw, amount_decimals,
    fee_raw, fee_decimals, status, ts, usd_raw, usd_decimals, fee_usd_raw, fee_usd_decimals) VALUES
    ('00000000-0000-0000-0000-000000000040', '00000000-0000-0000-0000-000000000010', 'ethereum', '0xfeed01',
     'in', 'ETH', '250000000000000000', 18, '21000', 9, 'confirmed', '2026-11-05T12:00:00Z', '50000', 2, '42', 3),
    ('00000000-0000-0000-0000-000000000041', '00000000-0000-0000-0000-000000000011', 'base', '0xfeed02',
     'out', 'ETH', '1', 18, NULL, NULL, 'pending', '2026-11-06T12:00:00Z', '1', 0, NULL, NULL);
";

const EXCHANGES: &str = "
INSERT INTO exchange_accounts (id, exchange, kind, parent_id, label, external_id, secret_id, permissions) VALUES
    ('00000000-0000-0000-0000-000000000050', 'binance', 'main', NULL, 'Main', '100', 6, 'read trade'),
    ('00000000-0000-0000-0000-000000000051', 'binance', 'sub', '00000000-0000-0000-0000-000000000050', 'Sub 1',
     '101', NULL, 'read');
INSERT INTO exchange_balances (id, account_id, asset, free_raw, free_decimals, locked_raw, locked_decimals, usd_raw,
    usd_decimals) VALUES
    ('00000000-0000-0000-0000-000000000054', '00000000-0000-0000-0000-000000000050', 'USDT', '10', 0, '0', 0, '10', 0),
    ('00000000-0000-0000-0000-000000000055', '00000000-0000-0000-0000-000000000050', 'BTC', '5', 1, '1', 1, '58452',
     0),
    ('00000000-0000-0000-0000-000000000056', '00000000-0000-0000-0000-000000000051', 'PEPE', '1000', 0, '0', 0, NULL,
     NULL);
INSERT INTO exchange_balances (id, account_id, wallet, asset, free_raw, free_decimals, locked_raw, locked_decimals,
    usd_raw, usd_decimals) VALUES
    ('00000000-0000-0000-0000-000000000057', '00000000-0000-0000-0000-000000000050', 'funding', 'USDT', '5', 0, '0', 0,
     '5', 0);
INSERT INTO exchange_reads (account_id, read_at, failed_at) VALUES
    ('00000000-0000-0000-0000-000000000050', '2026-11-22T10:00:00Z', NULL),
    ('00000000-0000-0000-0000-000000000051', '2026-11-22T09:00:00Z', '2026-11-22T10:00:00Z');
INSERT INTO wallet_exchange_addresses (id, wallet_id, exchange_account_id, network, address, memo, source) VALUES
    ('00000000-0000-0000-0000-000000000052', '00000000-0000-0000-0000-000000000010',
     '00000000-0000-0000-0000-000000000050', 'ETH', '0xdep1', NULL, 'api'),
    ('00000000-0000-0000-0000-000000000053', '00000000-0000-0000-0000-000000000012',
     '00000000-0000-0000-0000-000000000051', 'SOL', 'Dep2', 'memo 7', 'csv');
";

const PROJECTS: &str = "
INSERT INTO plugins (id, key, name, version, code_hash, enabled, manifest) VALUES
    ('00000000-0000-0000-0000-000000000060', 'swap', 'swap', '1.2.0', 'abc123', 1, '{\"requests\":[\"network\",\"signing\"]}'),
    ('00000000-0000-0000-0000-000000000061', 'idle', 'idle', '0.1.0', 'def456', 0, '');
INSERT INTO projects (id, name, description, status, notes, created_at) VALUES
    ('00000000-0000-0000-0000-000000000070', 'Nebula', 'L2', 'active', 'claim in Q1', '2026-11-01T00:00:00Z'),
    ('00000000-0000-0000-0000-000000000071', 'Aurora', '', 'paused', '', '2026-11-02T00:00:00Z');
INSERT INTO project_networks (id, project_id, chain_key) VALUES
    ('00000000-0000-0000-0000-000000000072', '00000000-0000-0000-0000-000000000070', 'ethereum'),
    ('00000000-0000-0000-0000-000000000073', '00000000-0000-0000-0000-000000000070', 'base');
INSERT INTO project_tasks (id, project_id, label, order_index, plugin_id) VALUES
    ('00000000-0000-0000-0000-000000000074', '00000000-0000-0000-0000-000000000070', 'Bridge', 0,
     '00000000-0000-0000-0000-000000000060'),
    ('00000000-0000-0000-0000-000000000075', '00000000-0000-0000-0000-000000000070', 'Swap', 1, NULL);
INSERT INTO runs (id, project_id, plugin_id, status, max_usd_raw, max_usd_decimals, max_actions, spent_usd_raw,
    spent_usd_decimals, started_at, finished_at) VALUES
    ('00000000-0000-0000-0000-000000000080', '00000000-0000-0000-0000-000000000070',
     '00000000-0000-0000-0000-000000000060', 'running', '5000', 2, 150, '1234', 2, '2026-11-13T19:50:00Z', NULL);
INSERT INTO task_completions (id, project_id, task_id, profile_id, wallet_id, run_id, completed_at) VALUES
    ('00000000-0000-0000-0000-000000000076', '00000000-0000-0000-0000-000000000070',
     '00000000-0000-0000-0000-000000000074', '00000000-0000-0000-0000-000000000003', NULL, NULL,
     '2026-11-11T08:00:00Z'),
    ('00000000-0000-0000-0000-000000000077', '00000000-0000-0000-0000-000000000070',
     '00000000-0000-0000-0000-000000000075', '00000000-0000-0000-0000-000000000003', NULL, NULL,
     '2026-11-12T08:00:00Z'),
    ('00000000-0000-0000-0000-000000000078', '00000000-0000-0000-0000-000000000070',
     '00000000-0000-0000-0000-000000000074', '00000000-0000-0000-0000-000000000004', NULL, NULL,
     '2026-11-11T09:00:00Z');
INSERT INTO run_items (id, run_id, profile_id, wallet_id, status, attempts, error) VALUES
    ('00000000-0000-0000-0000-000000000081', '00000000-0000-0000-0000-000000000080',
     '00000000-0000-0000-0000-000000000003', NULL, 'done', 1, NULL),
    ('00000000-0000-0000-0000-000000000082', '00000000-0000-0000-0000-000000000080', NULL,
     '00000000-0000-0000-0000-000000000012', 'failed', 3, 'timeout');
INSERT INTO runs (id, project_id, plugin_id, status, max_usd_raw, max_usd_decimals, max_actions, spent_usd_raw,
    spent_usd_decimals, started_at, finished_at) VALUES
    ('00000000-0000-0000-0000-000000000086', NULL, NULL, 'done', '100', 0, 1, '0', 0, '2026-11-13T19:00:00Z',
     '2026-11-13T19:01:00Z');
INSERT INTO run_events (id, run_id, item_id, ts, level, step, message, attempt) VALUES
    ('00000000-0000-0000-0000-000000000083', '00000000-0000-0000-0000-000000000080',
     '00000000-0000-0000-0000-000000000081', '2026-11-13T19:51:00Z', 'info', 'swap', 'itemDone', 1),
    ('00000000-0000-0000-0000-000000000084', '00000000-0000-0000-0000-000000000080',
     '00000000-0000-0000-0000-000000000082', '2026-11-13T19:52:00Z', 'error', 'bridge', 'failedItem; err=timeout', 3),
    ('00000000-0000-0000-0000-000000000085', '00000000-0000-0000-0000-000000000080',
     '00000000-0000-0000-0000-000000000082', '2026-11-13T19:52:30Z', 'info', 'bridge', 'signed; kind=message', 3),
    ('00000000-0000-0000-0000-000000000087', '00000000-0000-0000-0000-000000000086',
     NULL, '2026-11-13T19:00:00Z', 'info', 'run', 'start; limit=100; actions=1; hours=1', NULL);
";

const OTHER: &str = "
INSERT INTO activity_log (id, ts, category, action, details) VALUES
    ('00000000-0000-0000-0000-000000000090', '2026-11-13T10:00:00.000Z', 'wallets', 'reveal_key',
     'wallet=00000000-0000-0000-0000-000000000010'),
    ('00000000-0000-0000-0000-000000000095', '2026-11-13T10:05:00.000Z', 'profiles', 'create', 'count=1'),
    ('00000000-0000-0000-0000-000000000096', '2026-11-13T10:10:00.000Z', 'export', 'ok', 'set=run_events; rows=2');
INSERT INTO app_settings (key, value) VALUES ('language', 'en'), ('autolock_minutes', '15');
INSERT INTO custom_evm_chains (id, label, chain_id, rpc_url, symbol) VALUES
    ('00000000-0000-0000-0000-000000000091', 'Nova', 9999, 'https://rpc.nova.example', 'NOVA');
INSERT INTO chain_sources (id, chain_key, rpc_url, secret_id) VALUES
    ('00000000-0000-0000-0000-000000000092', 'ethereum', 'https://eth.example', 7);
INSERT INTO portfolio_snapshots (id, chain_key, usd_raw, usd_decimals, ts) VALUES
    ('00000000-0000-0000-0000-000000000093', NULL, '302500', 2, '2026-11-13T19:00:00Z'),
    ('00000000-0000-0000-0000-000000000094', 'ethereum', '300000', 2, '2026-11-13T19:00:00Z');
";

/// The migrated in-memory database with the fixture rows.
pub fn database() -> Database {
    let database = memory_database();
    database
        .with(|conn| {
            for part in [PEOPLE, EXCHANGES, PROJECTS, OTHER] {
                conn.execute_batch(part)?;
            }
            Ok(())
        })
        .expect("the fixture loads");
    database
}
