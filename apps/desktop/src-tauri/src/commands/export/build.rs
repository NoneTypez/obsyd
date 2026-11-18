//! The rows of one plan as a CSV file or as preview cells. A gated cell is filled only by `resolve` (the vault,
//! behind the export pass) and only in the file; the preview never asks for it.

use zeroize::Zeroizing;

use crate::db::{ColumnDef, ExportRow, Format, Gate, RawCell, Reading, set_def};
use crate::vault::{SecretBytes, SecretId};

use super::csv::{Cell, CsvWriter};
use super::plan::Plan;
use super::types::ExportError;

/// Gives the value of one secret, or `None` (an exchange record without a passphrase).
pub type Resolve<'a> =
    dyn FnMut(Reading, SecretId) -> Result<Option<SecretBytes>, ExportError> + 'a;

const HEX: &[u8; 16] = b"0123456789abcdef";

/// Text as is; anything else as `0x` and hex. Sized up front: a growing `String` would leave copies behind.
fn push_secret(out: &mut String, bytes: &SecretBytes) {
    match std::str::from_utf8(bytes.expose()) {
        Ok(text) => out.push_str(text),
        Err(_) => {
            out.push_str("0x");
            for byte in bytes.expose() {
                out.push(char::from(HEX[usize::from(byte >> 4)]));
                out.push(char::from(HEX[usize::from(byte & 0x0f)]));
            }
        }
    }
}

fn secret_len(bytes: &SecretBytes) -> usize {
    match std::str::from_utf8(bytes.expose()) {
        Ok(text) => text.len(),
        Err(_) => 2 + 2 * bytes.len(),
    }
}

/// The lines of a gated cell joined by `\n`, each line the value of its secret.
fn gated_text(
    reading: Reading,
    ids: &[Option<SecretId>],
    resolve: &mut Resolve<'_>,
) -> Result<Zeroizing<String>, ExportError> {
    let mut values = Vec::with_capacity(ids.len());
    for id in ids {
        values.push(match id {
            Some(id) => resolve(reading, *id)?,
            None => None,
        });
    }
    let size = values.iter().flatten().map(secret_len).sum::<usize>() + ids.len();
    let mut out = Zeroizing::new(String::with_capacity(size));
    for (line, value) in values.iter().enumerate() {
        if line > 0 {
            out.push('\n');
        }
        if let Some(value) = value {
            push_secret(&mut out, value);
        }
    }
    Ok(out)
}

fn cell_text(
    column: &ColumnDef,
    cell: &RawCell,
    resolve: &mut Resolve<'_>,
) -> Result<Zeroizing<String>, ExportError> {
    match (column.gate, cell) {
        (Gate::Open, RawCell::Value(value)) => {
            Ok(Zeroizing::new(value.clone().unwrap_or_default()))
        }
        (Gate::Secret(reading), RawCell::Secrets(ids)) => gated_text(reading, ids, resolve),
        _ => Err(ExportError::Damaged),
    }
}

/// The CSV file of `rows`: the header of the chosen columns, then one line per row.
pub fn csv_file(
    plan: &Plan,
    rows: &[ExportRow],
    resolve: &mut Resolve<'_>,
) -> Result<Zeroizing<Vec<u8>>, ExportError> {
    let def = set_def(plan.set);
    let mut writer = CsvWriter::new();
    let keys = plan.keys();
    writer.row(&keys.iter().map(|key| Cell::Text(key)).collect::<Vec<_>>());
    for row in rows {
        let mut texts = Vec::with_capacity(plan.columns.len());
        for &i in &plan.columns {
            let cell = row.cells.get(i).ok_or(ExportError::Damaged)?;
            texts.push(cell_text(&def.columns[i], cell, resolve)?);
        }
        let cells: Vec<Cell<'_>> = plan
            .columns
            .iter()
            .zip(&texts)
            .map(
                |(&i, text)| match (def.columns[i].gate, def.columns[i].format) {
                    (Gate::Open, Format::Text) => Cell::Text(text),
                    _ => Cell::Raw(text),
                },
            )
            .collect();
        writer.row(&cells);
    }
    Ok(writer.finish())
}

/// The chosen cells of `rows` for the dialog; a gated cell is `None`.
pub fn preview_rows(plan: &Plan, rows: &[ExportRow]) -> Vec<Vec<Option<String>>> {
    rows.iter()
        .map(|row| {
            plan.columns
                .iter()
                .map(|&i| match row.cells.get(i) {
                    Some(RawCell::Value(value)) => value.clone(),
                    _ => None,
                })
                .collect()
        })
        .collect()
}
