//! The schema keeps the rules of the data model itself ([[0009]]): tests break each rule on purpose.

use rusqlite::Connection;

use super::{DbError, MIGRATIONS, Violation, apply_migrations};

const TABLES: [&str; 29] = [
    "activity_log",
    "app_settings",
    "balances",
    "chain_sources",
    "custom_evm_chains",
    "exchange_accounts",
    "exchange_balances",
    "exchange_reads",
    "plugins",
    "portfolio_snapshots",
    "prices",
    "profile_accounts",
    "profile_groups",
    "profiles",
    "project_networks",
    "project_tasks",
    "projects",
    "proxies",
    "run_allowlist",
    "run_events",
    "run_items",
    "runs",
    "secrets",
    "task_completions",
    "token_meta",
    "transactions",
    "wallet_exchange_addresses",
    "wallet_tokens",
    "wallets",
];

/// A fictional UUID: the schema checks the length of ids.
pub(super) fn id(n: u32) -> String {
    format!("00000000-0000-4000-8000-{n:012}")
}

pub(super) fn fresh() -> Connection {
    let mut conn = Connection::open_in_memory().expect("opens in memory");
    conn.pragma_update(None, "foreign_keys", true)
        .expect("turns foreign keys on");
    apply_migrations(&mut conn, MIGRATIONS).expect("migrations apply");
    conn
}

pub(super) fn run(conn: &Connection, sql: &str) -> Result<usize, DbError> {
    conn.execute(sql, []).map_err(DbError::from)
}

pub(super) fn ok(conn: &Connection, sql: &str) {
    run(conn, sql).unwrap_or_else(|error| panic!("{sql}: {error}"));
}

pub(super) fn violation(conn: &Connection, sql: &str) -> Violation {
    match run(conn, sql) {
        Err(DbError::Violation(kind)) => kind,
        other => panic!("expected a violation of {sql}, got {other:?}"),
    }
}

pub(super) fn secret(conn: &Connection) {
    ok(
        conn,
        "INSERT INTO secrets (kind, nonce, ciphertext) VALUES (1, zeroblob(12), zeroblob(48))",
    );
}

pub(super) fn wallet(
    conn: &Connection,
    n: u32,
    profile: Option<u32>,
    chain: &str,
    address: &str,
) -> String {
    secret(conn);
    let profile = profile.map_or("NULL".to_owned(), |p| format!("'{}'", id(p)));
    format!(
        "INSERT INTO wallets (id, profile_id, chain_key, address, secret_id, origin) \
         VALUES ('{}', {profile}, '{chain}', '{address}', (SELECT MAX(id) FROM secrets), 'generated')",
        id(n)
    )
}

pub(super) fn profile(conn: &Connection, n: u32) {
    ok(
        conn,
        &format!(
            "INSERT INTO profiles (id, label) VALUES ('{}', 'fictional-profile')",
            id(n)
        ),
    );
}

#[test]
fn the_schema_has_exactly_the_tables_of_the_architecture() {
    let conn = fresh();
    let mut found: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .and_then(|mut q| q.query_map([], |r| r.get(0)).and_then(Iterator::collect))
        .expect("lists tables");
    found.sort();
    assert_eq!(found, TABLES);
}

fn columns(conn: &Connection, table: &str) -> Vec<(String, String, i64)> {
    conn.prepare(&format!(
        "SELECT name, type, pk FROM pragma_table_info('{table}')"
    ))
    .and_then(|mut q| {
        q.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .and_then(Iterator::collect)
    })
    .expect("reads columns")
}

#[test]
fn no_column_holds_a_float_and_no_plain_table_holds_a_secret() {
    let conn = fresh();
    for table in TABLES {
        let all = columns(&conn, table);
        assert!(!all.is_empty(), "{table} has no columns");
        for (name, kind, _) in all {
            let kind = kind.to_uppercase();
            assert!(
                !["REAL", "FLOA", "DOUB"]
                    .iter()
                    .any(|word| kind.contains(word)),
                "{table}.{name} is a float"
            );
            let secretive = [
                "password", "private", "seed", "secret", "mnemonic", "api_key",
            ]
            .iter()
            .any(|word| name.contains(word));
            assert!(
                !secretive || name == "secret_id",
                "{table}.{name} looks like a secret"
            );
        }
    }
}

#[test]
fn every_table_has_a_text_uuid_key_except_secrets() {
    let conn = fresh();
    for table in TABLES {
        let key: Vec<_> = columns(&conn, table)
            .into_iter()
            .filter(|c| c.2 > 0)
            .collect();
        assert_eq!(key.len(), 1, "{table} has no single-column key");
        let expected = match table {
            "secrets" => "INTEGER",
            _ => "TEXT",
        };
        assert_eq!(key[0].1, expected, "{table}.{}", key[0].0);
    }
    assert!(violation_free_id_length(&conn));
}

fn violation_free_id_length(conn: &Connection) -> bool {
    run(
        conn,
        "INSERT INTO profile_groups (id, name) VALUES ('short', 'x')",
    )
    .is_err()
}

#[test]
fn a_profile_has_at_most_one_wallet_per_network_and_an_address_lives_once_per_network() {
    let conn = fresh();
    profile(&conn, 1);
    profile(&conn, 2);
    ok(
        &conn,
        &wallet(&conn, 10, Some(1), "ethereum", "fictional-address-a"),
    );
    let second_in_profile = wallet(&conn, 11, Some(1), "ethereum", "fictional-address-b");
    assert_eq!(
        violation(&conn, &second_in_profile),
        Violation::ProfileChainTaken
    );
    let same_address = wallet(&conn, 12, Some(2), "ethereum", "fictional-address-a");
    assert_eq!(violation(&conn, &same_address), Violation::AddressTaken);
    // other network, same address text: allowed
    ok(
        &conn,
        &wallet(&conn, 13, Some(2), "base", "fictional-address-a"),
    );
}

#[test]
fn wallets_without_a_profile_may_be_many_per_network() {
    let conn = fresh();
    for (n, address) in [
        (10, "fictional-pool-a"),
        (11, "fictional-pool-b"),
        (12, "fictional-pool-c"),
    ] {
        ok(&conn, &wallet(&conn, n, None, "ethereum", address));
    }
}

#[test]
fn deleting_a_profile_keeps_its_wallets_and_deleting_a_used_secret_is_refused() {
    let conn = fresh();
    profile(&conn, 1);
    ok(
        &conn,
        &wallet(&conn, 10, Some(1), "ethereum", "fictional-address-a"),
    );
    ok(
        &conn,
        &format!("DELETE FROM profiles WHERE id = '{}'", id(1)),
    );
    let left: Option<String> = conn
        .query_row("SELECT profile_id FROM wallets", [], |r| r.get(0))
        .expect("the wallet is still there");
    assert_eq!(left, None);
    assert_eq!(
        violation(&conn, "DELETE FROM secrets"),
        Violation::ForeignKey
    );
}
