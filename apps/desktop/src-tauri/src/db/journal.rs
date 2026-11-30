//! The journal (L01, ADR 0094): the lines of every run of a project at once. The caller names the keys it has words
//! for; the database filters by key, run, level and step, so counts and pages agree, and reads by the place a line
//! was written (`rowid`). A line is `key; name=value` (ADR 0078): its key is the text before the first `;`. A limit
//! line other than the spend limit is said by the meter of the run card, so the journal leaves it out, as RN04 does.

use rusqlite::{Row, named_params};

use super::DbError;
use super::handle::Database;
use super::run_detail::TARGET_NAME;

/// Which lines: their keys (required) and, when given, one run, one level, one step.
#[derive(Debug, Clone, Copy)]
pub struct JournalFilter<'a> {
    pub keys: &'a [&'a str],
    pub run: Option<&'a str>,
    pub level: Option<&'a str>,
    pub step: Option<&'a str>,
}

/// A page: the newest or the oldest `n`, the `n` before a place, or the `n` after one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JournalPage {
    Newest(u32),
    Oldest(u32),
    Before(i64, u32),
    After(i64, u32),
}

/// One line with its place, its run's names and the name of the target it is about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JournalRow {
    pub seq: i64,
    pub ts: String,
    pub level: String,
    pub step: String,
    pub message: String,
    pub run_id: String,
    pub project: String,
    pub plugin: Option<String>,
    pub target: Option<String>,
    /// The attempt the target was on when the line was written (L02).
    pub attempt: Option<u32>,
}

/// A run the journal has lines of, by its names.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JournalRun {
    pub id: String,
    pub project: String,
    pub plugin: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Journal(Database);

/// The lines of runs of projects the caller has words for; `:keys` is a JSON list.
const LINES: &str = "FROM run_events e JOIN runs r ON r.id = e.run_id JOIN projects p ON p.id = r.project_id \
     LEFT JOIN plugins g ON g.id = r.plugin_id \
     WHERE substr(e.message, 1, instr(e.message || ';', ';') - 1) IN (SELECT value FROM json_each(:keys)) \
     AND NOT (e.message LIKE 'limitReached%' AND ('; ' || e.message || ';') NOT LIKE '%; limit=spend;%') \
     AND (:run IS NULL OR e.run_id = :run) AND (:level IS NULL OR e.level = :level) \
     AND (:step IS NULL OR e.step = :step)";

fn keys_json(keys: &[&str]) -> String {
    serde_json::to_string(keys).unwrap_or_else(|_| "[]".to_owned())
}

fn journal_row(row: &Row<'_>) -> rusqlite::Result<JournalRow> {
    Ok(JournalRow {
        seq: row.get(0)?,
        ts: row.get(1)?,
        level: row.get(2)?,
        step: row.get(3)?,
        message: row.get(4)?,
        run_id: row.get(5)?,
        project: row.get(6)?,
        plugin: row.get(7)?,
        target: row.get(8)?,
        attempt: row.get(9)?,
    })
}

/// The bounds and the order of a page; the page is turned to oldest first afterwards when read newest first.
fn bounds(page: JournalPage) -> (&'static str, i64, i64, u32) {
    match page {
        JournalPage::Newest(n) => ("DESC", i64::MIN, i64::MAX, n),
        JournalPage::Oldest(n) => ("ASC", i64::MIN, i64::MAX, n),
        JournalPage::Before(seq, n) => ("DESC", i64::MIN, seq, n),
        JournalPage::After(seq, n) => ("ASC", seq, i64::MAX, n),
    }
}

impl Journal {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub(super) fn database(&self) -> &Database {
        &self.0
    }

    /// A page of lines, oldest first.
    pub fn events(
        &self,
        filter: &JournalFilter<'_>,
        page: JournalPage,
    ) -> Result<Vec<JournalRow>, DbError> {
        let (order, above, below, limit) = bounds(page);
        let sql = format!(
            "SELECT e.rowid, e.ts, e.level, e.step, e.message, e.run_id, p.name, g.name, \
             (SELECT {TARGET_NAME} FROM run_items i WHERE i.id = e.item_id), e.attempt {LINES} \
             AND e.rowid > :above AND e.rowid < :below ORDER BY e.rowid {order} LIMIT :limit"
        );
        let keys = keys_json(filter.keys);
        let mut rows = self.0.with(|conn| {
            let mut query = conn.prepare(&sql)?;
            let params = named_params! {
                ":keys": keys, ":run": filter.run, ":level": filter.level, ":step": filter.step,
                ":above": above, ":below": below, ":limit": i64::from(limit),
            };
            let rows = query.query_map(params, journal_row)?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        if order == "DESC" {
            rows.reverse();
        }
        Ok(rows)
    }

    /// How many lines the filter has.
    pub fn count(&self, filter: &JournalFilter<'_>) -> Result<u32, DbError> {
        self.count_after(filter, i64::MIN)
    }

    /// The errors of the filter written after `seen`.
    pub fn unread(&self, filter: &JournalFilter<'_>, seen: i64) -> Result<u32, DbError> {
        let errors = JournalFilter {
            level: Some("error"),
            ..*filter
        };
        self.count_after(&errors, seen)
    }

    fn count_after(&self, filter: &JournalFilter<'_>, above: i64) -> Result<u32, DbError> {
        let sql = format!("SELECT count(*) {LINES} AND e.rowid > :above");
        let keys = keys_json(filter.keys);
        let count: i64 = self.0.with(|conn| {
            let params = named_params! {
                ":keys": keys, ":run": filter.run, ":level": filter.level, ":step": filter.step,
                ":above": above,
            };
            Ok(conn.query_row(&sql, params, |row| row.get(0))?)
        })?;
        Ok(u32::try_from(count).unwrap_or(u32::MAX))
    }

    /// The runs that have lines, newest first by their start.
    pub fn runs(&self, keys: &[&str]) -> Result<Vec<JournalRun>, DbError> {
        let sql = format!(
            "SELECT r.id, p.name, g.name FROM runs r JOIN projects p ON p.id = r.project_id \
             LEFT JOIN plugins g ON g.id = r.plugin_id WHERE r.id IN (SELECT e.run_id {LINES}) \
             ORDER BY coalesce(r.started_at, r.created_at) DESC, r.rowid DESC"
        );
        let keys = keys_json(keys);
        self.0.with(|conn| {
            let mut query = conn.prepare(&sql)?;
            let params = named_params! { ":keys": keys, ":run": None::<&str>, ":level": None::<&str>, ":step": None::<&str> };
            let rows = query.query_map(params, |row| {
                Ok(JournalRun {
                    id: row.get(0)?,
                    project: row.get(1)?,
                    plugin: row.get(2)?,
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    /// The steps the lines name, each once, in alphabetical order; an empty step is none.
    pub fn steps(&self, keys: &[&str]) -> Result<Vec<String>, DbError> {
        let sql = format!("SELECT DISTINCT e.step {LINES} AND e.step <> '' ORDER BY e.step");
        let keys = keys_json(keys);
        self.0.with(|conn| {
            let mut query = conn.prepare(&sql)?;
            let params = named_params! { ":keys": keys, ":run": None::<&str>, ":level": None::<&str>, ":step": None::<&str> };
            let rows = query.query_map(params, |row| row.get(0))?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }
}
