//! The migration runner: numbered SQL files, applied in order, the applied number kept in `PRAGMA user_version`.
//! Every migration runs in one transaction together with the version bump, so a failure leaves the database as it was.

use rusqlite::Connection;

use super::error::DbError;

#[derive(Debug, Clone, Copy)]
pub struct Migration {
    pub version: u32,
    pub name: &'static str,
    pub sql: &'static str,
    /// The migration rebuilds a table: it runs with foreign keys off (a `DROP TABLE` would cascade otherwise) and is
    /// checked with `foreign_key_check` before it commits (W07, ADR 0052).
    pub foreign_keys_off: bool,
}

/// Every migration of the product, in order. A new one is a new file and a new line here, never an edit of an old one.
pub const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "core",
        sql: include_str!("migrations/0001_core.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 2,
        name: "cache",
        sql: include_str!("migrations/0002_cache.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 3,
        name: "projects_runs",
        sql: include_str!("migrations/0003_projects_runs.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 4,
        name: "run_permits",
        sql: include_str!("migrations/0004_run_permits.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 5,
        name: "runs_without_project",
        sql: include_str!("migrations/0005_runs_without_project.sql"),
        foreign_keys_off: true,
    },
    Migration {
        version: 6,
        name: "fee_decimals",
        sql: include_str!("migrations/0006_fee_decimals.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 7,
        name: "exchange_balances",
        sql: include_str!("migrations/0007_exchange_balances.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 8,
        name: "deposit_address_source",
        sql: include_str!("migrations/0008_deposit_address_source.sql"),
        foreign_keys_off: true,
    },
    Migration {
        version: 9,
        name: "exchange_funding_balances",
        sql: include_str!("migrations/0009_exchange_funding_balances.sql"),
        foreign_keys_off: true,
    },
    Migration {
        version: 10,
        name: "proxy_checks",
        sql: include_str!("migrations/0010_proxy_checks.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 11,
        name: "project_updated",
        sql: include_str!("migrations/0011_project_updated.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 12,
        name: "transaction_values",
        sql: include_str!("migrations/0012_transaction_values.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 13,
        name: "run_items",
        sql: include_str!("migrations/0013_run_items.sql"),
        foreign_keys_off: true,
    },
    Migration {
        version: 14,
        name: "plugins",
        sql: include_str!("migrations/0014_plugins.sql"),
        foreign_keys_off: true,
    },
    Migration {
        version: 15,
        name: "plugin_tests",
        sql: include_str!("migrations/0015_plugin_tests.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 16,
        name: "run_event_attempt",
        sql: include_str!("migrations/0016_run_event_attempt.sql"),
        foreign_keys_off: false,
    },
    Migration {
        version: 17,
        name: "found_tokens",
        sql: include_str!("migrations/0017_found_tokens.sql"),
        foreign_keys_off: false,
    },
];

pub fn latest_version(migrations: &[Migration]) -> u32 {
    migrations.last().map_or(0, |last| last.version)
}

pub fn current_version(conn: &Connection) -> Result<u32, DbError> {
    Ok(conn.query_row("PRAGMA user_version", [], |row| row.get(0))?)
}

/// Brings the database to the last migration and returns its version.
pub fn apply(conn: &mut Connection, migrations: &[Migration]) -> Result<u32, DbError> {
    let numbered = migrations
        .iter()
        .zip(1u32..)
        .all(|(migration, number)| migration.version == number);
    if !numbered {
        return Err(DbError::BadMigrationList);
    }
    let known = latest_version(migrations);
    let found = current_version(conn)?;
    if found > known {
        return Err(DbError::FutureSchema { found, known });
    }
    for migration in migrations.iter().filter(|m| m.version > found) {
        run_one(conn, migration)?;
    }
    Ok(known)
}

fn run_one(conn: &mut Connection, migration: &Migration) -> Result<(), DbError> {
    if !migration.foreign_keys_off {
        return run_in_transaction(conn, migration);
    }
    let failed = |_| DbError::Migration {
        version: migration.version,
    };
    // The pragma is a no-op inside a transaction, so it goes around it; it comes back on also after a failure.
    conn.pragma_update(None, "foreign_keys", false)
        .map_err(failed)?;
    let result = run_in_transaction(conn, migration);
    conn.pragma_update(None, "foreign_keys", true)
        .map_err(failed)?;
    result
}

fn run_in_transaction(conn: &mut Connection, migration: &Migration) -> Result<(), DbError> {
    let failed = |_| DbError::Migration {
        version: migration.version,
    };
    let tx = conn.transaction().map_err(failed)?;
    tx.execute_batch(migration.sql).map_err(failed)?;
    if migration.foreign_keys_off {
        let dangling: bool = tx
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM pragma_foreign_key_check)",
                [],
                |row| row.get(0),
            )
            .map_err(failed)?;
        if dangling {
            return Err(DbError::Migration {
                version: migration.version,
            });
        }
    }
    // `user_version` takes a literal, not a parameter; the number is ours.
    tx.execute_batch(&format!("PRAGMA user_version = {}", migration.version))
        .map_err(failed)?;
    tx.commit().map_err(failed)
}

#[cfg(test)]
mod tests {
    use super::*;

    const ONE: Migration = Migration {
        version: 1,
        name: "one",
        sql: "CREATE TABLE a (id INTEGER PRIMARY KEY, note TEXT NOT NULL);",
        foreign_keys_off: false,
    };
    const TWO: Migration = Migration {
        version: 2,
        name: "two",
        sql: "CREATE TABLE b (id INTEGER PRIMARY KEY); ALTER TABLE a ADD COLUMN extra TEXT;",
        foreign_keys_off: false,
    };
    const BROKEN: Migration = Migration {
        version: 3,
        name: "broken",
        sql: "CREATE TABLE c (id INTEGER PRIMARY KEY); INSERT INTO missing_table VALUES (1);",
        foreign_keys_off: false,
    };

    fn memory() -> Connection {
        Connection::open_in_memory().expect("opens in memory")
    }

    fn has_table(conn: &Connection, name: &str) -> bool {
        conn.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
            [name],
            |row| row.get::<_, i64>(0),
        )
        .expect("reads the catalog")
            == 1
    }

    #[test]
    fn a_clean_database_gets_every_migration_and_the_last_version() {
        let mut conn = memory();
        assert_eq!(current_version(&conn), Ok(0));
        assert_eq!(apply(&mut conn, &[ONE, TWO]), Ok(2));
        assert_eq!(current_version(&conn), Ok(2));
        assert!(has_table(&conn, "a") && has_table(&conn, "b"));
    }

    #[test]
    fn a_database_of_the_previous_version_keeps_its_data_and_gets_the_rest() {
        let mut conn = memory();
        assert_eq!(apply(&mut conn, &[ONE]), Ok(1));
        conn.execute("INSERT INTO a (note) VALUES ('fictional-row')", [])
            .expect("writes");
        assert_eq!(apply(&mut conn, &[ONE, TWO]), Ok(2));
        let note: String = conn
            .query_row("SELECT note FROM a", [], |row| row.get(0))
            .expect("the row survived");
        assert_eq!(note, "fictional-row");
        assert!(has_table(&conn, "b"));
    }

    #[test]
    fn applying_twice_changes_nothing() {
        let mut conn = memory();
        apply(&mut conn, &[ONE, TWO]).expect("first run");
        assert_eq!(apply(&mut conn, &[ONE, TWO]), Ok(2));
    }

    #[test]
    fn a_failing_migration_is_rolled_back_whole_and_keeps_the_old_version() {
        let mut conn = memory();
        let result = apply(&mut conn, &[ONE, TWO, BROKEN]);
        assert_eq!(result, Err(DbError::Migration { version: 3 }));
        assert_eq!(current_version(&conn), Ok(2));
        assert!(!has_table(&conn, "c"), "the half-applied table stayed");
    }

    #[test]
    fn a_database_newer_than_the_program_is_refused() {
        let mut conn = memory();
        apply(&mut conn, &[ONE, TWO]).expect("runs");
        let result = apply(&mut conn, &[ONE]);
        assert_eq!(result, Err(DbError::FutureSchema { found: 2, known: 1 }));
    }

    #[test]
    fn migrations_must_be_numbered_one_two_three() {
        let mut conn = memory();
        for list in [&[TWO][..], &[ONE, ONE][..], &[ONE, BROKEN][..]] {
            assert_eq!(apply(&mut conn, list), Err(DbError::BadMigrationList));
        }
        assert_eq!(current_version(&conn), Ok(0));
    }

    #[test]
    fn the_product_migrations_are_numbered_from_one() {
        for (index, migration) in MIGRATIONS.iter().enumerate() {
            assert_eq!(migration.version as usize, index + 1, "{}", migration.name);
        }
    }
}
