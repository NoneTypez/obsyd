//! The check of criterion 2: the real schema against the registry and the list of exclusions. It reads the tables
//! from `sqlite_master` and their fields from `PRAGMA table_info`, so a migration that adds a field is seen at once.

use std::collections::BTreeSet;

use crate::db::{Database, DbError};

use super::exclusions::EXCLUDED;
use super::registry::{ALL_SETS, set_def};

/// Every `(table, field)` of the open database, sorted.
pub fn schema_columns(database: &Database) -> Result<Vec<(String, String)>, DbError> {
    database.with(|conn| {
        let mut tables = conn.prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )?;
        let names: Vec<String> = tables.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
        let mut out = Vec::new();
        for table in names {
            let mut info = conn.prepare("SELECT name FROM pragma_table_info(?1) ORDER BY cid")?;
            let fields: Vec<String> = info.query_map([&table], |row| row.get(0))?.collect::<Result<_, _>>()?;
            out.extend(fields.into_iter().map(|field| (table.clone(), field)));
        }
        Ok(out)
    })
}

/// `table.field` names the registry exports or excludes.
fn accounted() -> BTreeSet<String> {
    let mut names: BTreeSet<String> = ALL_SETS
        .iter()
        .flat_map(|set| set_def(*set).columns.iter())
        .flat_map(|column| column.covers.iter().map(|name| (*name).to_owned()))
        .collect();
    for (table, fields, _) in EXCLUDED {
        names.extend(fields.iter().map(|field| format!("{table}.{field}")));
    }
    names
}

/// Fields of the schema that are neither exported nor excluded.
pub fn uncovered(schema: &[(String, String)]) -> Vec<String> {
    let known = accounted();
    let mut missing: Vec<String> = schema
        .iter()
        .map(|(table, field)| format!("{table}.{field}"))
        .filter(|name| !known.contains(name))
        .collect();
    missing.sort();
    missing
}

/// Names in the registry or the exclusions that the schema does not have (a renamed or dropped field).
pub fn stale_names(schema: &[(String, String)]) -> Vec<String> {
    let real: BTreeSet<String> = schema
        .iter()
        .map(|(table, field)| format!("{table}.{field}"))
        .collect();
    accounted()
        .into_iter()
        .filter(|name| !real.contains(name))
        .collect()
}
