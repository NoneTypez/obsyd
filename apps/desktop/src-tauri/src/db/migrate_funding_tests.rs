//! Exchange balances by account (E10, ADR 0068): 0009 rebuilds `exchange_balances` so an exchange account keeps
//! its trading and its funding account apart (OKX, KuCoin). Rows written before 0009 are of the trading account.

use rusqlite::Connection;

use super::migrate::{MIGRATIONS, apply};

const ACCOUNT: &str = "00000000-0000-0000-0000-000000000050";

fn before_0009() -> Connection {
    let mut conn = Connection::open_in_memory().expect("opens in memory");
    conn.pragma_update(None, "foreign_keys", true)
        .expect("foreign keys on");
    apply(&mut conn, &MIGRATIONS[..8]).expect("the first eight");
    conn.execute_batch(&format!(
        "INSERT INTO exchange_accounts (id, exchange, kind, label) VALUES ('{ACCOUNT}', 'okx', 'main', 'Main');
         INSERT INTO exchange_balances
             (id, account_id, asset, free_raw, free_decimals, locked_raw, locked_decimals, usd_raw, usd_decimals)
             VALUES ('00000000-0000-0000-0000-000000000090', '{ACCOUNT}', 'ETH', '25', 2, '0', 0, '75000', 2);"
    ))
    .expect("writes rows of 0008");
    conn
}

fn insert(conn: &Connection, n: u8, wallet: &str, asset: &str) -> bool {
    conn.execute(
        "INSERT INTO exchange_balances \
         (id, account_id, wallet, asset, free_raw, free_decimals, locked_raw, locked_decimals) \
         VALUES (?1, ?2, ?3, ?4, '1', 0, '0', 0)",
        rusqlite::params![
            format!("00000000-0000-0000-0000-0000000001{n:02}"),
            ACCOUNT,
            wallet,
            asset
        ],
    )
    .is_ok()
}

#[test]
fn rows_of_0008_are_of_the_trading_account_and_keep_their_amounts() {
    let mut conn = before_0009();
    apply(&mut conn, MIGRATIONS).expect("applies 0009");
    let row: (String, String, String, String) = conn
        .query_row(
            "SELECT wallet, asset, free_raw, usd_raw FROM exchange_balances",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .expect("one row");
    assert_eq!(
        row,
        ("trading".into(), "ETH".into(), "25".into(), "75000".into())
    );
}

#[test]
fn one_asset_has_one_row_per_account_of_the_exchange_account() {
    let mut conn = before_0009();
    apply(&mut conn, MIGRATIONS).expect("applies 0009");
    assert!(
        insert(&conn, 1, "funding", "ETH"),
        "funding next to trading"
    );
    assert!(!insert(&conn, 2, "funding", "ETH"), "twice in funding");
    assert!(!insert(&conn, 3, "trading", "ETH"), "twice in trading");
    assert!(!insert(&conn, 4, "margin", "BTC"), "only the two accounts");
}

#[test]
fn deleting_the_exchange_account_still_deletes_its_balances() {
    let mut conn = before_0009();
    apply(&mut conn, MIGRATIONS).expect("applies 0009");
    assert!(insert(&conn, 1, "funding", "ETH"));
    conn.execute("DELETE FROM exchange_accounts WHERE id = ?1", [ACCOUNT])
        .expect("deletes");
    let left: i64 = conn
        .query_row("SELECT count(*) FROM exchange_balances", [], |row| {
            row.get(0)
        })
        .expect("counts");
    assert_eq!(left, 0);
}
