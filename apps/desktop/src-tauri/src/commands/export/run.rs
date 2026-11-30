//! The export flows behind the commands: list the sets, preview, export. A gated column needs the master password
//! and the word, both checked here in the core (ADR 0033 item 7); every export and every refusal of the
//! confirmation is written to the audit log with names and counts only (item 9).

use crate::commands::AppVault;
use crate::db::{
    ALL_SETS, ActivityLog, Database, ExportRow, Exports, Gate, Reading, iso_utc, set_def,
};
use crate::notify::Lang;
use crate::vault::{
    ExportPart, ExportPass, PasswordInput, SecretBytes, SecretId, SecretKind, VaultError,
};

use super::build::{csv_file, preview_rows};
use super::place::{ExportFile, PickedExport, file_name, write_files};
use super::plan::{Plan, plans};
use super::shape::{Networks, shape_rows};
use super::shape_log::shape_log_rows;
use super::types::{
    ColumnInfo, ExportError, ExportReport, ExportRequest, FileContext, PreviewSet, SetInfo,
};

/// The word of confirmation in both languages of the catalog (`wl.exp.keys.word`).
pub const WORDS: [&str; 2] = ["EXPORT", "ЭКСПОРТ"];
const PREVIEW_ROWS: u32 = 3;
const AUDIT_CATEGORY: &str = "export";

fn exports(vault: &mut AppVault) -> Exports {
    Exports::new(vault.store_mut().database())
}

pub fn sets_with(vault: &mut AppVault) -> Result<Vec<SetInfo>, ExportError> {
    let exports = exports(vault);
    ALL_SETS
        .iter()
        .map(|&set| {
            let columns = set_def(set)
                .columns
                .iter()
                .map(|c| ColumnInfo {
                    key: c.key.to_owned(),
                    gated: matches!(c.gate, Gate::Secret(_)),
                })
                .collect();
            Ok(SetInfo {
                set,
                rows: exports.count(set)?,
                columns,
                period: set_def(set).period,
            })
        })
        .collect()
}

/// The rows of a plan in the shape of the file: its period, the wallets' networks, the journal's words.
fn rows_of(
    (exports, database): (&Exports, &Database),
    plan: &Plan,
    context: FileContext,
    limit: Option<u32>,
) -> Result<Vec<ExportRow>, ExportError> {
    let since = plan
        .period
        .map(|period| iso_utc(context.now_ms.saturating_sub(period.millis())));
    let mut rows = exports.read_since(plan.set, (plan.ids.as_deref(), since.as_deref()), limit)?;
    shape_rows(plan.set, &mut rows, &Networks::of(database));
    shape_log_rows(plan.set, &mut rows, database, context.lang)?;
    Ok(rows)
}

/// A few rows of each chosen set in English words; gated cells stay `null` and no password is asked.
#[cfg(test)]
pub fn preview_with(
    vault: &mut AppVault,
    request: &ExportRequest,
) -> Result<Vec<PreviewSet>, ExportError> {
    preview_in(vault, request, FileContext::now(Lang::En))
}

/// A few rows of each chosen set, the journal's in the words of `context`; gated cells stay `null`.
pub fn preview_in(
    vault: &mut AppVault,
    request: &ExportRequest,
    context: FileContext,
) -> Result<Vec<PreviewSet>, ExportError> {
    let exports = exports(vault);
    let database = vault.store_mut().database();
    plans(request)?
        .iter()
        .map(|plan| {
            let rows = rows_of((&exports, &database), plan, context, Some(PREVIEW_ROWS))?;
            let total = match &plan.ids {
                None => exports.count(plan.set)?,
                Some(ids) => u32::try_from(exports.read(plan.set, Some(ids), None)?.len())
                    .unwrap_or(u32::MAX),
            };
            Ok(PreviewSet {
                set: plan.set,
                columns: plan.keys().into_iter().map(str::to_owned).collect(),
                rows: preview_rows(plan, &rows),
                total,
            })
        })
        .collect()
}

pub fn today_with(vault: &mut AppVault) -> Result<String, ExportError> {
    Ok(exports(vault).today()?)
}

fn deny(log: &ActivityLog, gated: &[&Plan], reason: &str) -> Result<(), ExportError> {
    for plan in gated {
        let details = format!(
            "set={}; secret_columns={}; reason={reason}",
            set_def(plan.set).id,
            plan.gated_keys().join(",")
        );
        log.append(AUDIT_CATEGORY, "denied", &details)?;
    }
    Ok(())
}

/// The pass of the vault when a gated column is chosen; `None` when none is.
fn confirm(
    vault: &mut AppVault,
    plans: &[Plan],
    log: &ActivityLog,
    password: Option<String>,
    word: Option<String>,
) -> Result<Option<ExportPass>, ExportError> {
    let gated: Vec<&Plan> = plans
        .iter()
        .filter(|p| !p.gated_keys().is_empty())
        .collect();
    if gated.is_empty() {
        return Ok(None);
    }
    let (Some(password), Some(word)) = (password, word) else {
        return Err(ExportError::ConfirmationRequired);
    };
    let password = PasswordInput::new(password);
    if !WORDS.contains(&word.trim()) {
        deny(log, &gated, "word")?;
        return Err(ExportError::WrongWord);
    }
    match vault.confirm_export(&password) {
        Ok(pass) => Ok(Some(pass)),
        Err(VaultError::WrongPassword) => {
            deny(log, &gated, "password")?;
            Err(ExportError::WrongPassword)
        }
        Err(error) => Err(error.into()),
    }
}

/// The value of one gated cell line, from the vault behind the pass.
fn resolve(
    vault: &mut AppVault,
    pass: Option<&ExportPass>,
    reading: Reading,
    id: SecretId,
) -> Result<Option<SecretBytes>, ExportError> {
    let pass = pass.ok_or(ExportError::ConfirmationRequired)?;
    let part = match reading {
        Reading::WalletKey => ExportPart::Text(&[SecretKind::PrivateKey, SecretKind::Seed]),
        // A password, or a token of Discord or GitHub (P04, ADR 0071).
        Reading::AccountSecret => {
            ExportPart::Text(&[SecretKind::AccountPassword, SecretKind::ServiceApiKey])
        }
        Reading::ProxyPassword => ExportPart::Text(&[SecretKind::ProxyPassword]),
        Reading::ServiceApiKey => ExportPart::Text(&[SecretKind::ServiceApiKey]),
        Reading::ExchangeApiSecret => ExportPart::ExchangeSecret,
        Reading::ExchangePassphrase => ExportPart::ExchangePassphrase,
        Reading::ExchangeApiKey => ExportPart::ExchangeApiKey,
    };
    Ok(vault.export_secret(pass, id, part)?)
}

/// The files of every plan, in memory, with the row count of each.
fn build_files(
    vault: &mut AppVault,
    plans: &[Plan],
    (pass, context): (Option<&ExportPass>, FileContext),
    date: &str,
) -> Result<Vec<ExportFile>, ExportError> {
    let exports = exports(vault);
    let database = vault.store_mut().database();
    let mut files = Vec::with_capacity(plans.len());
    for plan in plans {
        let rows = rows_of((&exports, &database), plan, context, None)?;
        let bytes = csv_file(plan, &rows, &mut |reading, id| {
            resolve(vault, pass, reading, id)
        })?;
        files.push(ExportFile {
            name: file_name(plan.set, date),
            bytes,
            rows: rows.len(),
        });
    }
    Ok(files)
}

fn report(name: String, plans: &[Plan], files: &[ExportFile]) -> ExportReport {
    let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    ExportReport {
        name,
        files: count(files.len()),
        rows: count(files.iter().map(|f| f.rows).sum()),
        columns: count(plans.iter().map(|p| p.columns.len()).sum()),
        gated_columns: count(plans.iter().map(|p| p.gated_keys().len()).sum()),
    }
}

/// Exports the request to the chosen place, the journal's sets in English words. A success forgets the place.
pub fn export_with(
    vault: &mut AppVault,
    picked: &PickedExport,
    request: &ExportRequest,
    password: Option<String>,
    word: Option<String>,
) -> Result<ExportReport, ExportError> {
    let context = FileContext::now(Lang::En);
    export_in(vault, picked, request, (password, word), context)
}

/// Exports the request to the chosen place, the journal's sets in the words and period of `context`. A success
/// forgets the place.
pub fn export_in(
    vault: &mut AppVault,
    picked: &PickedExport,
    request: &ExportRequest,
    (password, word): (Option<String>, Option<String>),
    context: FileContext,
) -> Result<ExportReport, ExportError> {
    let plans = plans(request)?;
    let place = picked.get().ok_or(ExportError::NoPlace)?;
    if place.folder != (plans.len() > 1) {
        return Err(ExportError::PlaceMismatch);
    }
    let log = ActivityLog::new(vault.store_mut().database());
    let pass = confirm(vault, &plans, &log, password, word)?;
    let date = today_with(vault)?;
    let files = build_files(vault, &plans, (pass.as_ref(), context), &date)?;
    let name = write_files(&place, &date, &files)?;
    for (plan, file) in plans.iter().zip(&files) {
        let details = format!(
            "set={}; rows={}; columns={}; secret_columns={}",
            set_def(plan.set).id,
            file.rows,
            plan.columns.len(),
            plan.gated_keys().join(",")
        );
        log.append(AUDIT_CATEGORY, "ok", &details)?;
    }
    picked.clear();
    Ok(report(name, &plans, &files))
}
