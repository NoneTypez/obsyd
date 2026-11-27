//! Installed plugins (PL02, ADR 0082): 0014 rebuilds `plugins` with the manifest's id as `key` (one row per plugin:
//! a second install of the same id is an update), a plugin off by default and the time of its last update, and
//! pins a run to the version it runs (`runs.plugin_hash`). Rows written before keep their ids, so the tasks and runs
//! that point to them still do.

use rusqlite::Connection;

use super::migrate::{MIGRATIONS, apply};

const PLUGIN: &str = "00000000-0000-0000-0000-0000000000p1";
const PROJECT: &str = "00000000-0000-0000-0000-000000000300";
const RUN: &str = "00000000-0000-0000-0000-000000000100";
const HASH: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

fn before_0014() -> Connection {
    let mut conn = Connection::open_in_memory().expect("opens in memory");
    conn.pragma_update(None, "foreign_keys", true)
        .expect("foreign keys on");
    apply(&mut conn, &MIGRATIONS[..13]).expect("the first thirteen");
    conn.execute_batch(&format!(
        "INSERT INTO plugins (id, name, version, code_hash) VALUES ('{PLUGIN}', 'Galxe', '1.4.2', 'a1b2');
         INSERT INTO projects (id, name, status) VALUES ('{PROJECT}', 'Example', 'active');
         INSERT INTO project_tasks (id, project_id, label, order_index, plugin_id)
             VALUES ('00000000-0000-0000-0000-000000000301', '{PROJECT}', 'Claim', 0, '{PLUGIN}');
         INSERT INTO runs (id, project_id, plugin_id, status, max_actions)
             VALUES ('{RUN}', '{PROJECT}', '{PLUGIN}', 'done', 1);"
    ))
    .expect("writes rows of 0013");
    conn
}

fn after() -> Connection {
    let mut conn = before_0014();
    apply(&mut conn, MIGRATIONS).expect("applies 0014");
    conn
}

#[test]
fn a_plugin_written_before_keeps_its_id_its_switch_and_whoever_points_to_it() {
    let conn = after();
    let (key, enabled, updated): (String, i64, Option<String>) = conn
        .query_row(
            "SELECT key, enabled, updated_at FROM plugins WHERE id = ?1",
            [PLUGIN],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .expect("the plugin");
    assert_eq!((key.as_str(), enabled, updated), (PLUGIN, 1, None));
    let pointing: i64 = conn
        .query_row(
            "SELECT (SELECT count(*) FROM project_tasks WHERE plugin_id = ?1)
                  + (SELECT count(*) FROM runs WHERE plugin_id = ?1)",
            [PLUGIN],
            |row| row.get(0),
        )
        .expect("counts");
    assert_eq!(pointing, 2);
    let broken: i64 = conn
        .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| {
            row.get(0)
        })
        .expect("checks");
    assert_eq!(broken, 0);
}

#[test]
fn a_new_plugin_is_off_and_one_id_of_a_manifest_is_one_row() {
    let conn = after();
    let insert = |id: &str, key: &str| {
        conn.execute(
            "INSERT INTO plugins (id, key, name, version, code_hash) VALUES (?1, ?2, 'Drop', '1.0.0', ?3)",
            [id, key, HASH],
        )
    };
    insert("00000000-0000-0000-0000-0000000000p2", "example-drop").expect("installs");
    let enabled: i64 = conn
        .query_row(
            "SELECT enabled FROM plugins WHERE key = 'example-drop'",
            [],
            |row| row.get(0),
        )
        .expect("reads");
    assert_eq!(enabled, 0);
    assert!(insert("00000000-0000-0000-0000-0000000000p3", "example-drop").is_err());
    for bad in ["", "Example", "-drop", "a b", &"a".repeat(65)] {
        assert!(
            insert("00000000-0000-0000-0000-0000000000p4", bad).is_err(),
            "{bad}"
        );
    }
}

#[test]
fn a_run_is_pinned_to_a_whole_hash_of_its_version() {
    let conn = after();
    let pin = |hash: &str| {
        conn.execute(
            "UPDATE runs SET plugin_hash = ?1 WHERE id = ?2",
            [hash, RUN],
        )
    };
    pin(HASH).expect("pins");
    for bad in ["", "abc", &HASH.to_uppercase(), &format!("{HASH}0")] {
        assert!(pin(bad).is_err(), "{bad}");
    }
}
