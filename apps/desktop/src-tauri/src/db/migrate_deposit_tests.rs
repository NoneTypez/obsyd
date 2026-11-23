//! Deposit addresses with a source (E05, ADR 0063): 0008 rebuilds `wallet_exchange_addresses` so a binding of a
//! wallet to an exchange account may wait without an address, and every address says where it came from. Rows
//! written before 0008 were entered by hand.

use rusqlite::Connection;

use super::migrate::{MIGRATIONS, apply};

const WALLET: &str = "00000000-0000-0000-0000-000000000010";
const OTHER_WALLET: &str = "00000000-0000-0000-0000-000000000011";
const ACCOUNT: &str = "00000000-0000-0000-0000-000000000050";

fn before_0008() -> Connection {
    let mut conn = Connection::open_in_memory().expect("opens in memory");
    conn.pragma_update(None, "foreign_keys", true)
        .expect("foreign keys on");
    apply(&mut conn, &MIGRATIONS[..7]).expect("the first seven");
    conn.execute_batch(&format!(
        "INSERT INTO secrets (id, kind, nonce, ciphertext) VALUES
             (1, 1, zeroblob(12), zeroblob(48)), (2, 1, zeroblob(12), zeroblob(48));
         INSERT INTO wallets (id, chain_key, address, secret_id, origin) VALUES
             ('{WALLET}', 'evm', '0xF1C710aa00000000000000000000000000000001', 1, 'generated'),
             ('{OTHER_WALLET}', 'evm', '0xF1C710aa00000000000000000000000000000002', 2, 'generated');
         INSERT INTO exchange_accounts (id, exchange, kind, label) VALUES ('{ACCOUNT}', 'binance', 'main', 'Main');
         INSERT INTO wallet_exchange_addresses (id, wallet_id, exchange_account_id, network, address, memo)
             VALUES ('00000000-0000-0000-0000-000000000090', '{WALLET}', '{ACCOUNT}', 'evm:1', '0xfictional', '7');"
    ))
    .expect("writes rows of 0007");
    conn
}

fn insert(
    conn: &Connection,
    n: u8,
    wallet: &str,
    address: Option<&str>,
    source: Option<&str>,
) -> bool {
    insert_in(conn, n, &format!("evm:10{n}"), wallet, address, source)
}

fn insert_in(
    conn: &Connection,
    n: u8,
    network: &str,
    wallet: &str,
    address: Option<&str>,
    source: Option<&str>,
) -> bool {
    conn.execute(
        "INSERT INTO wallet_exchange_addresses (id, wallet_id, exchange_account_id, network, address, source) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![
            format!("00000000-0000-0000-0000-0000000001{n:02}"),
            wallet,
            ACCOUNT,
            network,
            address,
            source
        ],
    )
    .is_ok()
}

#[test]
fn rows_of_0007_keep_their_address_and_read_as_manual() {
    let mut conn = before_0008();
    assert_eq!(apply(&mut conn, &MIGRATIONS[..8]), Ok(8));
    let row: (String, Option<String>, Option<String>) = conn
        .query_row(
            "SELECT address, memo, source FROM wallet_exchange_addresses WHERE wallet_id = ?1",
            [WALLET],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .expect("reads the row");
    assert_eq!(
        row,
        (
            "0xfictional".into(),
            Some("7".into()),
            Some("manual".into())
        )
    );
}

#[test]
fn a_binding_may_wait_without_an_address_but_an_address_needs_a_source() {
    let mut conn = before_0008();
    apply(&mut conn, &MIGRATIONS[..8]).expect("0008");
    assert!(
        insert(&conn, 1, WALLET, None, None),
        "a binding without an address"
    );
    assert!(
        insert(&conn, 2, OTHER_WALLET, None, None),
        "another wallet waits too"
    );
    assert!(
        !insert(&conn, 3, WALLET, Some("0xa"), None),
        "an address without a source"
    );
    assert!(
        !insert(&conn, 4, WALLET, None, Some("api")),
        "a source without an address"
    );
    assert!(
        !insert(&conn, 5, WALLET, Some("0xa"), Some("mail")),
        "an unknown source"
    );
}

#[test]
fn one_address_still_belongs_to_one_wallet() {
    let mut conn = before_0008();
    apply(&mut conn, &MIGRATIONS[..8]).expect("0008");
    assert!(insert_in(
        &conn,
        1,
        "evm:1",
        OTHER_WALLET,
        Some("0xshared"),
        Some("csv")
    ));
    assert!(!insert_in(
        &conn,
        2,
        "evm:1",
        WALLET,
        Some("0xshared"),
        Some("api")
    ));
    let index: i64 = conn
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE name = 'wallet_exchange_addresses_account'",
            [],
            |row| row.get(0),
        )
        .expect("reads the schema");
    assert_eq!(index, 1, "the account index is rebuilt");
}
