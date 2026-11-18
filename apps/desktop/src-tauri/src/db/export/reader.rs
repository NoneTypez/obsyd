//! Reading the rows of a data set. A gated column comes back as secret ids only: this module never sees a value.

use rusqlite::Row;
use rusqlite::types::ValueRef;

use crate::db::{Database, DbError};
use crate::vault::SecretId;

use super::decimal;
use super::registry::{ExportSet, Gate, SetDef, set_def};

/// One cell as the database holds it: open text (NULL is `None`) or the ids of the secrets of a gated cell, one per
/// line (`None` is a line without a secret).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RawCell {
    Value(Option<String>),
    Secrets(Vec<Option<SecretId>>),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportRow {
    pub id: String,
    pub cells: Vec<RawCell>,
}

#[derive(Debug, Clone)]
pub struct Exports(Database);

fn text_of(row: &Row<'_>, index: usize) -> rusqlite::Result<Option<String>> {
    match row.get_ref(index)? {
        ValueRef::Null => Ok(None),
        ValueRef::Integer(number) => Ok(Some(number.to_string())),
        ValueRef::Text(bytes) => Ok(Some(String::from_utf8_lossy(bytes).into_owned())),
        other => Err(rusqlite::Error::InvalidColumnType(
            index,
            String::new(),
            other.data_type(),
        )),
    }
}

/// `"4\n\n7"` is three lines: secret 4, none, secret 7. NULL is an empty cell.
fn secret_ids(text: Option<String>, index: usize) -> rusqlite::Result<Vec<Option<SecretId>>> {
    let Some(text) = text else {
        return Ok(Vec::new());
    };
    text.split('\n')
        .map(|line| match line {
            "" => Ok(None),
            digits => digits
                .parse::<u32>()
                .map(|id| Some(SecretId(id)))
                .map_err(|_| {
                    rusqlite::Error::InvalidColumnType(
                        index,
                        String::new(),
                        rusqlite::types::Type::Text,
                    )
                }),
        })
        .collect()
}

fn decode(row: &Row<'_>, def: &SetDef) -> rusqlite::Result<ExportRow> {
    let id = text_of(row, 0)?.unwrap_or_default();
    let mut cells = Vec::with_capacity(def.columns.len());
    for (offset, column) in def.columns.iter().enumerate() {
        let index = offset + 1;
        let text = text_of(row, index)?;
        cells.push(match column.gate {
            Gate::Open => RawCell::Value(text),
            Gate::Secret(_) => RawCell::Secrets(secret_ids(text, index)?),
        });
    }
    Ok(ExportRow { id, cells })
}

impl Exports {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// The rows of `set` in its own order: all of them, or those whose id is in `ids` (unknown ids are ignored),
    /// at most `limit`.
    pub fn read(
        &self,
        set: ExportSet,
        ids: Option<&[String]>,
        limit: Option<u32>,
    ) -> Result<Vec<ExportRow>, DbError> {
        let def = set_def(set);
        let filter = ids
            .map(serde_json::to_string)
            .transpose()
            .map_err(|_| DbError::Corrupt)?;
        let limit = limit.map_or(-1, i64::from);
        self.0.with(|conn| {
            decimal::register(conn)?;
            let mut query = conn.prepare_cached(def.query)?;
            let rows = query.query_map(rusqlite::params![filter, limit], |row| decode(row, def))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    pub fn count(&self, set: ExportSet) -> Result<u32, DbError> {
        let def = set_def(set);
        self.0.with(|conn| {
            decimal::register(conn)?;
            let count: i64 = conn.query_row(
                &format!("SELECT count(*) FROM ({})", def.query),
                rusqlite::params![Option::<String>::None, -1_i64],
                |row| row.get(0),
            )?;
            Ok(u32::try_from(count).unwrap_or(u32::MAX))
        })
    }

    /// The local date, `YYYY-MM-DD`, for the names of the files.
    pub fn today(&self) -> Result<String, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))?)
        })
    }
}
