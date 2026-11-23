//! More rules of the schema: exchange accounts and deposit addresses, money and time, runs and completions.

use rusqlite::Connection;

use super::Violation;
use super::schema_tests::{fresh, id, ok, profile, violation, wallet};

fn exchange_account(
    conn: &Connection,
    n: u32,
    exchange: &str,
    kind: &str,
    parent: Option<u32>,
) -> String {
    let parent = parent.map_or("NULL".to_owned(), |p| format!("'{}'", id(p)));
    let _ = conn;
    format!(
        "INSERT INTO exchange_accounts (id, exchange, kind, parent_id, label) \
         VALUES ('{}', '{exchange}', '{kind}', {parent}, 'fictional-label')",
        id(n)
    )
}

#[test]
fn a_sub_account_needs_a_main_parent_of_the_same_exchange() {
    let conn = fresh();
    ok(&conn, &exchange_account(&conn, 1, "alpha", "main", None));
    ok(&conn, &exchange_account(&conn, 2, "beta", "main", None));
    ok(&conn, &exchange_account(&conn, 3, "alpha", "sub", Some(1)));
    for bad in [
        exchange_account(&conn, 4, "alpha", "sub", None),
        exchange_account(&conn, 5, "alpha", "main", Some(1)),
        exchange_account(&conn, 6, "alpha", "sub", Some(3)),
        exchange_account(&conn, 7, "alpha", "sub", Some(2)),
    ] {
        assert_eq!(violation(&conn, &bad), Violation::Other, "{bad}");
    }
}

fn deposit(n: u32, wallet: u32, account: u32, network: &str, address: &str, memo: &str) -> String {
    format!(
        "INSERT INTO wallet_exchange_addresses (id, wallet_id, exchange_account_id, network, address, memo, source) \
         VALUES ('{}', '{}', '{}', '{network}', '{address}', {memo}, 'manual')",
        id(n),
        id(wallet),
        id(account)
    )
}

#[test]
fn a_deposit_address_belongs_to_one_wallet_even_with_another_memo() {
    let conn = fresh();
    ok(&conn, &exchange_account(&conn, 1, "alpha", "main", None));
    ok(&conn, &exchange_account(&conn, 2, "alpha", "sub", Some(1)));
    ok(
        &conn,
        &wallet(&conn, 10, None, "ethereum", "fictional-address-a"),
    );
    ok(
        &conn,
        &wallet(&conn, 11, None, "ethereum", "fictional-address-b"),
    );
    ok(
        &conn,
        &deposit(20, 10, 1, "ethereum", "fictional-deposit-1", "NULL"),
    );
    let shared = deposit(21, 11, 2, "ethereum", "fictional-deposit-1", "'memo-2'");
    assert_eq!(violation(&conn, &shared), Violation::ExchangeAddressShared);
    let again = deposit(22, 10, 1, "ethereum", "fictional-deposit-2", "NULL");
    assert_eq!(violation(&conn, &again), Violation::Other);
    // another network may reuse the text; another wallet and account get their own address
    ok(
        &conn,
        &deposit(23, 10, 1, "base", "fictional-deposit-1", "NULL"),
    );
    ok(
        &conn,
        &deposit(24, 11, 2, "ethereum", "fictional-deposit-3", "NULL"),
    );
}

#[test]
fn money_is_digits_and_a_scale_and_times_are_iso_utc() {
    let conn = fresh();
    ok(
        &conn,
        &wallet(&conn, 10, None, "ethereum", "fictional-address-a"),
    );
    let balance = |raw: &str, decimals: i32, usd: &str, fetched: &str| {
        format!(
            "INSERT INTO balances (id, wallet_id, chain_key, asset, amount_raw, amount_decimals, usd_raw, usd_decimals, fetched_at) \
             VALUES ('{}', '{}', 'ethereum', 'native', '{raw}', {decimals}, {usd}, {usd}, '{fetched}')",
            id(30),
            id(10)
        )
    };
    let good = balance(
        "123456789012345678901234567890",
        18,
        "NULL",
        "2026-11-16T10:20:30.123Z",
    );
    ok(&conn, &good);
    ok(&conn, "DELETE FROM balances");
    for (raw, decimals, fetched) in [
        ("1.5", 18, "2026-11-16T10:20:30Z"),
        ("-5", 18, "2026-11-16T10:20:30Z"),
        ("", 18, "2026-11-16T10:20:30Z"),
        ("5", 256, "2026-11-16T10:20:30Z"),
        ("5", 18, "yesterday"),
        ("5", 18, "2026-11-16 10:20:30"),
    ] {
        let bad = balance(raw, decimals, "NULL", fetched);
        assert_eq!(
            violation(&conn, &bad),
            Violation::Other,
            "{raw} {decimals} {fetched}"
        );
    }
}

#[test]
fn a_run_item_names_a_profile_or_a_wallet_and_a_completion_is_unique_per_task_and_profile() {
    let conn = fresh();
    profile(&conn, 1);
    ok(
        &conn,
        &format!(
            "INSERT INTO projects (id, name, status) VALUES ('{}', 'fictional-project', 'active')",
            id(40)
        ),
    );
    ok(
        &conn,
        &format!(
            "INSERT INTO project_tasks (id, project_id, label, order_index) VALUES ('{}', '{}', 'fictional-task', 1)",
            id(41),
            id(40)
        ),
    );
    ok(
        &conn,
        &format!(
            "INSERT INTO runs (id, project_id, status) VALUES ('{}', '{}', 'draft')",
            id(42),
            id(40)
        ),
    );
    let item = format!(
        "INSERT INTO run_items (id, run_id, profile_id, status) VALUES ('{}', '{}', NULL, 'queued')",
        id(43),
        id(42)
    );
    assert_eq!(violation(&conn, &item), Violation::Other);
    let done = |n: u32| {
        format!(
            "INSERT INTO task_completions (id, project_id, task_id, profile_id, wallet_id, completed_at) \
         VALUES ('{}', '{}', '{}', '{}', NULL, '2026-11-16T10:20:30Z')",
            id(n),
            id(40),
            id(41),
            id(1)
        )
    };
    ok(&conn, &done(50));
    assert_eq!(violation(&conn, &done(51)), Violation::Other);
}

#[test]
fn a_usd_value_is_both_parts_or_neither() {
    let conn = fresh();
    ok(
        &conn,
        &wallet(&conn, 10, None, "ethereum", "fictional-address-a"),
    );
    let balance = |usd_raw: &str, usd_decimals: &str| {
        format!(
            "INSERT INTO balances (id, wallet_id, chain_key, asset, amount_raw, amount_decimals, usd_raw, usd_decimals, fetched_at) \
             VALUES ('{}', '{}', 'ethereum', 'native', '1', 18, {usd_raw}, {usd_decimals}, '2026-11-16T10:20:30Z')",
            id(31),
            id(10)
        )
    };
    assert_eq!(violation(&conn, &balance("'5'", "NULL")), Violation::Other);
    assert_eq!(violation(&conn, &balance("NULL", "2")), Violation::Other);
    ok(&conn, &balance("'1234'", "2"));
}
