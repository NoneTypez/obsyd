//! Items of a run (RN01b, ADR 0078): 0013 rebuilds `run_items` with the statuses of the reference, the steps a
//! target finished, the signatures it was given and an error word, and links a run to the run it retries. Items
//! written before 0013 keep their ids, so the events that point to them still do.

use rusqlite::Connection;

use super::migrate::{MIGRATIONS, apply};

const RUN: &str = "00000000-0000-0000-0000-000000000100";
const DONE_RUN: &str = "00000000-0000-0000-0000-000000000200";
const WALLET: &str = "00000000-0000-0000-0000-000000000010";
const QUEUED: &str = "00000000-0000-0000-0000-000000000101";
const OF_DONE: &str = "00000000-0000-0000-0000-000000000201";

fn before_0013() -> Connection {
    let mut conn = Connection::open_in_memory().expect("opens in memory");
    conn.pragma_update(None, "foreign_keys", true)
        .expect("foreign keys on");
    apply(&mut conn, &MIGRATIONS[..12]).expect("the first twelve");
    conn.execute_batch(&format!(
        "INSERT INTO secrets (id, kind, nonce, ciphertext) VALUES (1, 1, zeroblob(12), zeroblob(48));
         INSERT INTO wallets (id, chain_key, address, secret_id, origin)
             VALUES ('{WALLET}', 'evm', '0x00000000000000000000000000000000000000a1', 1, 'generated');
         INSERT INTO runs (id, status, max_actions) VALUES ('{RUN}', 'running', 5), ('{DONE_RUN}', 'done', 1);
         INSERT INTO run_items (id, run_id, wallet_id, status) VALUES
             ('{QUEUED}', '{RUN}', '{WALLET}', 'queued'), ('{OF_DONE}', '{DONE_RUN}', '{WALLET}', 'queued');
         INSERT INTO run_events (id, run_id, item_id, ts, level, step, message) VALUES
             ('00000000-0000-0000-0000-000000000102', '{RUN}', '{QUEUED}', '2026-11-26T10:00:00Z', 'info', 'run', 'x');"
    ))
    .expect("writes rows of 0012");
    conn
}

fn item(conn: &Connection, id: &str) -> (String, i64, i64, i64) {
    conn.query_row(
        "SELECT status, attempts, steps_done, actions FROM run_items WHERE id = ?1",
        [id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
    )
    .expect("the item")
}

fn set(conn: &Connection, sql: &str) -> bool {
    conn.execute(sql, []).is_ok()
}

#[test]
fn items_of_0012_keep_their_ids_and_events_and_a_finished_run_has_no_waiting_item() {
    let mut conn = before_0013();
    apply(&mut conn, MIGRATIONS).expect("applies 0013");
    assert_eq!(item(&conn, QUEUED), ("queued".to_owned(), 0, 0, 0));
    assert_eq!(item(&conn, OF_DONE), ("done".to_owned(), 0, 0, 0));
    let linked: i64 = conn
        .query_row(
            "SELECT count(*) FROM run_events WHERE item_id = ?1",
            [QUEUED],
            |row| row.get(0),
        )
        .expect("counts");
    assert_eq!(linked, 1);
}

#[test]
fn an_item_takes_only_the_statuses_of_the_reference_and_an_error_word() {
    let mut conn = before_0013();
    apply(&mut conn, MIGRATIONS).expect("applies 0013");
    for status in ["queued", "running", "done", "failed", "stopped"] {
        let sql = format!("UPDATE run_items SET status = '{status}' WHERE id = '{QUEUED}'");
        assert!(set(&conn, &sql), "{status}");
    }
    let refused = [
        format!("UPDATE run_items SET status = 'paused' WHERE id = '{QUEUED}'"),
        format!("UPDATE run_items SET error = 'Nonce too low' WHERE id = '{QUEUED}'"),
        format!("UPDATE run_items SET error = '' WHERE id = '{QUEUED}'"),
        format!(
            "UPDATE run_items SET error = '{}' WHERE id = '{QUEUED}'",
            "a".repeat(33)
        ),
        format!("UPDATE run_items SET steps_done = -1 WHERE id = '{QUEUED}'"),
        format!("UPDATE run_items SET actions = -1 WHERE id = '{QUEUED}'"),
    ];
    for sql in refused {
        assert!(!set(&conn, &sql), "{sql}");
    }
    let word = format!("UPDATE run_items SET error = 'rpc' WHERE id = '{QUEUED}'");
    assert!(set(&conn, &word));
}

#[test]
fn a_retry_points_to_its_run_and_loses_the_link_when_that_run_goes() {
    let mut conn = before_0013();
    apply(&mut conn, MIGRATIONS).expect("applies 0013");
    let retry = "00000000-0000-0000-0000-000000000300";
    assert!(set(
        &conn,
        &format!(
            "INSERT INTO runs (id, status, retry_of) VALUES ('{retry}', 'running', '{DONE_RUN}')"
        )
    ));
    assert!(!set(
        &conn,
        "INSERT INTO runs (id, status, retry_of) VALUES ('00000000-0000-0000-0000-000000000301', \
         'running', '00000000-0000-0000-0000-000000000999')"
    ));
    assert!(set(
        &conn,
        &format!("DELETE FROM runs WHERE id = '{DONE_RUN}'")
    ));
    let link: Option<String> = conn
        .query_row("SELECT retry_of FROM runs WHERE id = ?1", [retry], |row| {
            row.get(0)
        })
        .expect("the retry");
    assert_eq!(link, None);
}
