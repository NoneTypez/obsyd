//! The journal's files (L02, ADR 0095), through the real export: the run log and the audit log as the journal shows
//! them, in the window's words, narrowed to a period; criterion 1 — no secret reaches either file.

use super::place::PickedExport;
use super::run::{export_in, preview_in};
use super::test_seed::{KEY, choice, place, seeded};
use super::types::{ExportPeriod, ExportRequest, FileContext};
use crate::commands::test_fixture::{Fixture, PASSWORD};
use crate::db::ExportSet;
use crate::db::journal_fixture::journal_rows;
use crate::notify::Lang;
use crate::vault::{SecretBytes, SecretKind, VaultError};

const ACCOUNT_PASSWORD: &str = "fictional-account-pass-4242";
/// 2026-11-20T00:00:00Z.
const NOW_MS: u64 = 1_795_132_800_000;

/// The seeded vault plus a run of a project with three lines of the journal (and a signature line), an account
/// with a stored password, and the audit records of showing the wallet key, the account's password and the API key of
/// a network's source.
fn journal() -> Fixture {
    let fixture = seeded();
    fixture
        .call(|v| {
            let secret = v.put(
                SecretKind::AccountPassword,
                SecretBytes::new(ACCOUNT_PASSWORD.as_bytes().to_vec()),
            )?;
            journal_rows(&v.store_mut().database(), secret).map_err(|_| VaultError::Storage)
        })
        .0
        .expect("writes the journal");
    fixture
}

fn request(set: ExportSet, period: Option<ExportPeriod>) -> ExportRequest {
    let mut choice = choice(set, None);
    choice.period = period;
    ExportRequest { sets: vec![choice] }
}

fn context(lang: Lang) -> FileContext {
    FileContext {
        lang,
        now_ms: NOW_MS,
    }
}

/// The file of one set, written by the export flow without a password or a word.
fn file_of(fixture: &Fixture, request: &ExportRequest, lang: Lang) -> String {
    let path = fixture.dir().join("journal.csv");
    let picked: PickedExport = place(&path, false);
    fixture
        .call(|v| Ok(export_in(v, &picked, request, (None, None), context(lang))))
        .0
        .expect("the vault call runs")
        .expect("exports without a password");
    std::fs::read_to_string(&path)
        .expect("the file")
        .replace('\u{feff}', "")
}

fn no_secret_in(text: &str) {
    for secret in [
        KEY,
        ACCOUNT_PASSWORD,
        PASSWORD,
        "farm007@example.org",
        "0xfeed",
    ] {
        assert!(!text.contains(secret), "{secret} in {text}");
    }
}

#[test]
fn the_run_log_file_holds_the_journal_s_lines_in_words_and_no_secret() {
    let fixture = journal();
    let text = file_of(&fixture, &request(ExportSet::RunEvents, None), Lang::En);
    assert_eq!(
        text.split("\r\n").collect::<Vec<_>>(),
        [
            "time,run,level,step,message,item,attempt",
            "2026-11-19T21:31:00Z,Nebula L2 · claim,error,sign,Main: failed. Nonce too low,Main,4",
            "2026-11-19T21:30:00Z,Nebula L2 · claim,warn,claim,Main: attempt 2 after an error. Gas price rose above the cap,Main,2",
            "2026-11-01T00:00:00Z,Nebula L2 · claim,info,run,\"Run started: up to $300, 100 actions, 6\u{a0}h\",,",
            "",
        ]
    );
    no_secret_in(&text);
}

#[test]
fn the_audit_file_names_the_records_in_the_window_s_language_and_holds_no_secret() {
    let fixture = journal();
    let text = file_of(
        &fixture,
        &request(ExportSet::Audit, Some(ExportPeriod::Week)),
        Lang::Ru,
    );
    assert_eq!(
        text.split("\r\n").collect::<Vec<_>>(),
        [
            "time,action,object,result",
            "2026-11-19T20:07:00.000Z,Показ секрета,API-ключ: Ethereum,ok",
            "2026-11-19T20:05:00.000Z,Показ секрета,Секрет аккаунта: Farm 007 · Почта,ok",
            "2026-11-19T20:00:00.000Z,Показ секрета,Ключ кошелька: Main · ETHEREUM,ok",
            "",
        ]
    );
    no_secret_in(&text);
}

#[test]
fn a_period_keeps_what_was_written_since_its_start_and_the_preview_follows_it() {
    let fixture = journal();
    let day = file_of(
        &fixture,
        &request(ExportSet::RunEvents, Some(ExportPeriod::Day)),
        Lang::En,
    );
    assert_eq!(day.split("\r\n").count(), 4, "{day}");
    let preview = fixture
        .call(|v| {
            Ok(preview_in(
                v,
                &request(ExportSet::RunEvents, Some(ExportPeriod::Month)),
                context(Lang::Ru),
            ))
        })
        .0
        .expect("the vault call runs")
        .expect("previews");
    assert_eq!(
        preview[0].total, 3,
        "the dialog counts every row of the set"
    );
    let first = &preview[0].rows[0];
    assert_eq!(
        first[4].as_deref(),
        Some("Main: не удалось. Nonce слишком мал")
    );
    assert_eq!(first[1].as_deref(), Some("Nebula L2 · claim"));
}

/// The quoted words of the `IN (…)` list that starts with `first` in a query.
fn listed(query: &str, first: &str) -> Vec<String> {
    let start = query.find(&format!("IN ('{first}'")).expect("the list") + 4;
    let end = start + query[start..].find(')').expect("its end");
    query[start..end]
        .split(',')
        .map(|word| {
            word.trim_matches(|c: char| c.is_whitespace() || c == '\\' || c == '\'')
                .to_owned()
        })
        .collect()
}

#[test]
fn the_journal_s_lists_in_the_export_queries_are_the_journal_s_own() {
    let runs = crate::db::set_def(ExportSet::RunEvents).query_text();
    assert_eq!(listed(runs, "start"), crate::runs::CATALOG_KEYS);
    let audit = crate::db::set_def(ExportSet::Audit).query_text();
    assert_eq!(
        listed(audit, "wallets/reveal_key"),
        crate::commands::journal::AUDIT_KINDS
    );
}
