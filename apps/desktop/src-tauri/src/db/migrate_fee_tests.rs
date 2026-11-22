//! Fees in the decimals of their own coin (N04, ADR 0055): until 0006 every fee was written with 18 decimals, so a
//! Bitcoin fee in satoshi read 10^10 times too small in the panel and the export. 0006 sets the stored Bitcoin rows
//! to 8 and leaves every other row as it was.

use rusqlite::Connection;

use super::migrate::{MIGRATIONS, apply};

/// A history row as the code before 0006 wrote it (no wallet row: the test turns foreign keys off).
fn old_row(conn: &Connection, id: &str, chain_key: &str, fee: Option<&str>) {
    conn.execute(
        "INSERT INTO transactions (id, wallet_id, chain_key, hash, direction, asset, amount_raw, amount_decimals, \
         fee_raw, fee_decimals, status, ts) VALUES (?1, 'wallet-0000-0000-0000-000000000001', ?2, ?1, 'out', 'X', \
         '1', 8, ?3, CASE WHEN ?3 IS NULL THEN NULL ELSE 18 END, 'confirmed', '2026-11-21T10:00:00Z')",
        rusqlite::params![id, chain_key, fee],
    )
    .expect("writes an old row");
}

fn fee_decimals(conn: &Connection, id: &str) -> Option<u32> {
    conn.query_row(
        "SELECT fee_decimals FROM transactions WHERE id = ?1",
        [id],
        |row| row.get(0),
    )
    .expect("reads")
}

#[test]
fn stored_bitcoin_fees_get_eight_decimals_and_others_keep_theirs() {
    let mut conn = Connection::open_in_memory().expect("opens in memory");
    apply(&mut conn, &MIGRATIONS[..5]).expect("the first five");
    conn.pragma_update(None, "foreign_keys", false)
        .expect("foreign keys off");
    let id = |n: u8| format!("00000000-0000-0000-0000-{n:012}");
    old_row(&conn, &id(1), "bitcoin", Some("141"));
    old_row(&conn, &id(2), "bitcoin", None);
    old_row(&conn, &id(3), "evm:1", Some("21000000000000"));
    assert_eq!(apply(&mut conn, &MIGRATIONS[..6]), Ok(6));
    assert_eq!(fee_decimals(&conn, &id(1)), Some(8));
    assert_eq!(fee_decimals(&conn, &id(2)), None);
    assert_eq!(fee_decimals(&conn, &id(3)), Some(18));
}
