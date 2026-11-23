//! Criterion 2 of O01: every column of every table is exported by some column of the registry or excluded with a
//! reason. The check reads the real schema after the migrations, so a new column in a future migration fails it.

use super::coverage::{schema_columns, stale_names, uncovered};
use crate::db::test_support::memory_database;

#[test]
fn the_schema_has_the_27_tables_of_the_data_model() {
    let columns = schema_columns(&memory_database()).expect("reads the schema");
    let tables: std::collections::BTreeSet<&str> =
        columns.iter().map(|(t, _)| t.as_str()).collect();
    assert_eq!(tables.len(), 27, "{tables:?}");
}

#[test]
fn every_column_of_the_schema_is_exported_or_excluded_with_a_reason() {
    let columns = schema_columns(&memory_database()).expect("reads the schema");
    assert_eq!(uncovered(&columns), Vec::<String>::new());
}

#[test]
fn the_registry_names_no_column_that_does_not_exist() {
    let columns = schema_columns(&memory_database()).expect("reads the schema");
    assert_eq!(stale_names(&columns), Vec::<String>::new());
}

#[test]
fn a_new_column_in_a_migration_fails_the_check() {
    let database = memory_database();
    database
        .with(|conn| {
            conn.execute_batch("ALTER TABLE wallets ADD COLUMN nickname TEXT; CREATE TABLE gadgets (id TEXT PRIMARY KEY, size INTEGER);")?;
            Ok(())
        })
        .expect("the test migration applies");
    let columns = schema_columns(&database).expect("reads the schema");
    assert_eq!(
        uncovered(&columns),
        ["gadgets.id", "gadgets.size", "wallets.nickname"]
    );
}
