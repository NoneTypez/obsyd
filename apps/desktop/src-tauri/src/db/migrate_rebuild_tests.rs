//! Rebuilding a table (W07, ADR 0052): SQLite changes a column only by building the table anew, and `DROP TABLE`
//! with foreign keys on would cascade into the child rows. A migration marked `foreign_keys_off` runs with them off,
//! is checked with `foreign_key_check` before it commits, and leaves them on again either way.

use rusqlite::Connection;

use super::error::DbError;
use super::migrate::{MIGRATIONS, Migration, apply, current_version};

const PARENT: Migration = Migration {
    version: 1,
    name: "parent",
    sql: "CREATE TABLE p (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
          CREATE TABLE c (id INTEGER PRIMARY KEY, p_id INTEGER NOT NULL REFERENCES p (id) ON DELETE CASCADE);",
    foreign_keys_off: false,
};

const REBUILD: Migration = Migration {
    version: 2,
    name: "rebuild",
    sql: "CREATE TABLE p_new (id INTEGER PRIMARY KEY, name TEXT);
          INSERT INTO p_new (id, name) SELECT id, name FROM p;
          DROP TABLE p;
          ALTER TABLE p_new RENAME TO p;",
    foreign_keys_off: true,
};

const DANGLING: Migration = Migration {
    version: 2,
    name: "dangling",
    sql: "CREATE TABLE p_new (id INTEGER PRIMARY KEY, name TEXT);
          INSERT INTO p_new (id, name) SELECT id, name FROM p WHERE id <> 1;
          DROP TABLE p;
          ALTER TABLE p_new RENAME TO p;",
    foreign_keys_off: true,
};

fn with_foreign_keys() -> Connection {
    let conn = Connection::open_in_memory().expect("opens in memory");
    conn.pragma_update(None, "foreign_keys", true)
        .expect("foreign keys on");
    conn
}

fn foreign_keys_on(conn: &Connection) -> bool {
    conn.query_row("PRAGMA foreign_keys", [], |row| row.get::<_, i64>(0))
        .expect("reads the pragma")
        == 1
}

fn count(conn: &Connection, sql: &str) -> i64 {
    conn.query_row(sql, [], |row| row.get(0)).expect("counts")
}

fn parent_with_children() -> Connection {
    let mut conn = with_foreign_keys();
    apply(&mut conn, &[PARENT]).expect("first migration");
    conn.execute_batch(
        "INSERT INTO p (id, name) VALUES (1, 'one'), (2, 'two');
         INSERT INTO c (id, p_id) VALUES (10, 1), (20, 2);",
    )
    .expect("writes");
    conn
}

#[test]
fn a_rebuild_keeps_the_child_rows_and_turns_foreign_keys_back_on() {
    let mut conn = parent_with_children();
    assert_eq!(apply(&mut conn, &[PARENT, REBUILD]), Ok(2));
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM c"), 2, "the cascade ran");
    assert!(foreign_keys_on(&conn));
    let orphan = conn.execute("INSERT INTO c (id, p_id) VALUES (30, 99)", []);
    assert!(orphan.is_err(), "the child still points to the new table");
}

#[test]
fn a_rebuild_that_leaves_a_dangling_reference_is_rolled_back() {
    let mut conn = parent_with_children();
    let result = apply(&mut conn, &[PARENT, DANGLING]);
    assert_eq!(result, Err(DbError::Migration { version: 2 }));
    assert_eq!(current_version(&conn), Ok(1));
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM p"), 2);
    assert!(foreign_keys_on(&conn));
}

const PROJECT: &str = "00000000-0000-4000-8000-0000000000a1";
const RUN: &str = "00000000-0000-4000-8000-0000000000b1";
const PROFILE: &str = "00000000-0000-4000-8000-0000000000c1";

#[test]
fn migration_5_lets_a_run_have_no_project_and_keeps_every_run_row() {
    let mut conn = with_foreign_keys();
    apply(&mut conn, &MIGRATIONS[..4]).expect("up to the permits");
    conn.execute_batch(&format!(
        "INSERT INTO projects (id, name, status) VALUES ('{PROJECT}', 'fictional-project', 'active');
         INSERT INTO profiles (id, label) VALUES ('{PROFILE}', 'fictional-profile');
         INSERT INTO runs (id, project_id, status, stop_reason) VALUES ('{RUN}', '{PROJECT}', 'limit', 'spend');
         INSERT INTO run_items (id, run_id, profile_id, status)
             VALUES ('00000000-0000-4000-8000-0000000000d1', '{RUN}', '{PROFILE}', 'queued');
         INSERT INTO run_events (id, run_id, ts, level)
             VALUES ('00000000-0000-4000-8000-0000000000e1', '{RUN}', '2026-11-21T18:00:00.000Z', 'info');
         INSERT INTO run_allowlist (id, run_id, kind, chain_key, address)
             VALUES ('00000000-0000-4000-8000-0000000000f1', '{RUN}', 'recipient', 'evm:1', '0xA1');"
    ))
    .expect("writes a run of version 4");
    apply(&mut conn, MIGRATIONS).expect("every migration");
    for table in ["runs", "run_items", "run_events", "run_allowlist"] {
        assert_eq!(
            count(&conn, &format!("SELECT COUNT(*) FROM {table}")),
            1,
            "{table}"
        );
    }
    let reason: String = conn
        .query_row("SELECT stop_reason FROM runs", [], |row| row.get(0))
        .expect("reads");
    assert_eq!(reason, "spend");
    conn.execute(
        "INSERT INTO runs (id, project_id, status) VALUES ('00000000-0000-4000-8000-0000000000b2', NULL, 'running')",
        [],
    )
    .expect("a run without a project");
    let unknown = conn.execute(
        "INSERT INTO runs (id, project_id, status) VALUES ('00000000-0000-4000-8000-0000000000b3', \
         '00000000-0000-4000-8000-000000000099', 'running')",
        [],
    );
    assert!(unknown.is_err(), "an unknown project is still refused");
    let restrict = conn.execute(&format!("DELETE FROM projects WHERE id = '{PROJECT}'"), []);
    assert!(restrict.is_err(), "a project with runs is still kept");
    for index in ["runs_project", "runs_status"] {
        let sql =
            format!("SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = '{index}'");
        assert_eq!(count(&conn, &sql), 1, "{index}");
    }
}
