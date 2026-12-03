//! The cells of the journal's files as the journal says them (L02, ADR 0095): a line of the run log is its message
//! in the catalog's words (`rn.ev.*`), a record of the audit log its kind and object in words and its result as
//! `ok|denied|failed`, in the window's language. The same words as the screen (`commands::journal::words`).
//! Applied to the preview and to the file alike; other sets are left as they are.

use crate::commands::journal::{AuditResult, action_text, audit_row, line_text, object_text};
use crate::commands::runs::split_line;
use crate::db::{AuditEntry, Database, ExportRow, ExportSet, Journal, RawCell, Runs, set_def};
use crate::notify::Lang;

use super::types::ExportError;

fn column(set: ExportSet, key: &str) -> usize {
    set_def(set)
        .columns
        .iter()
        .position(|c| c.key == key)
        .unwrap_or(usize::MAX)
}

fn value(row: &ExportRow, at: usize) -> Option<&str> {
    match row.cells.get(at) {
        Some(RawCell::Value(Some(text))) => Some(text),
        _ => None,
    }
}

fn put(row: &mut ExportRow, at: usize, text: String) {
    if let Some(cell) = row.cells.get_mut(at) {
        *cell = RawCell::Value(Some(text));
    }
}

fn shape_line(row: &mut ExportRow, lang: Lang) {
    let set = ExportSet::RunEvents;
    let (message, item) = (column(set, "message"), column(set, "item"));
    let Some((event, vars)) = value(row, message).and_then(split_line) else {
        return;
    };
    let target = value(row, item).filter(|name| !name.is_empty());
    let text = line_text(lang, &event, &vars, target);
    put(row, message, text);
}

fn result_word(result: AuditResult) -> &'static str {
    match result {
        AuditResult::Ok => "ok",
        AuditResult::Denied => "denied",
        AuditResult::Failed => "failed",
    }
}

fn shape_record(
    row: &mut ExportRow,
    names: (&Journal, &Runs, &Database),
    lang: Lang,
) -> Result<(), ExportError> {
    let set = ExportSet::Audit;
    let at = |key| column(set, key);
    let (kind, details) = (value(row, at("action")), value(row, at("object")));
    let (Some((category, action)), Some(details)) = (kind.and_then(|k| k.split_once('/')), details)
    else {
        return Ok(());
    };
    let entry = AuditEntry {
        seq: 0,
        ts: value(row, at("time")).unwrap_or_default().to_owned(),
        category: category.to_owned(),
        action: action.to_owned(),
        details: details.to_owned(),
    };
    let Some(record) = audit_row(names, entry).map_err(|_| ExportError::Storage)? else {
        return Ok(());
    };
    put(row, at("action"), action_text(lang, record.action));
    put(row, at("object"), object_text(lang, &record.object));
    put(row, at("result"), result_word(record.result).to_owned());
    Ok(())
}

/// Writes the journal's cells of `rows` in words; other sets are left as they are.
pub fn shape_log_rows(
    set: ExportSet,
    rows: &mut [ExportRow],
    database: &Database,
    lang: Lang,
) -> Result<(), ExportError> {
    match set {
        ExportSet::RunEvents => rows.iter_mut().for_each(|row| shape_line(row, lang)),
        ExportSet::Audit => {
            let names = (
                &Journal::new(database.clone()),
                &Runs::new(database.clone()),
                database,
            );
            for row in rows {
                shape_record(row, names, lang)?;
            }
        }
        _ => {}
    }
    Ok(())
}
