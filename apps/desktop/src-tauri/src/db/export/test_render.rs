//! Test helper: a row of a data set as one line, cells joined by `|`; a secret id is `#id`, a line without one `-`.

use super::fixture;
use super::reader::{ExportRow, Exports, RawCell};
use super::registry::ExportSet;

pub fn render(row: &ExportRow) -> String {
    row.cells
        .iter()
        .map(|cell| match cell {
            RawCell::Value(value) => value.clone().unwrap_or_default(),
            RawCell::Secrets(ids) => ids
                .iter()
                .map(|id| id.map_or("-".to_owned(), |id| format!("#{}", id.0)))
                .collect::<Vec<_>>()
                .join("\n"),
        })
        .collect::<Vec<_>>()
        .join("|")
}

/// Every row of `set` in the fixture, rendered.
pub fn all_rows(set: ExportSet) -> Vec<String> {
    let rows = Exports::new(fixture::database())
        .read(set, None, None)
        .expect("the set reads");
    rows.iter().map(render).collect()
}
