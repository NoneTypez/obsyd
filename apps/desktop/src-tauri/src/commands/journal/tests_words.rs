//! The words of a journal line and of an audit record in a CSV file (L02, ADR 0095) are the screen's: the cases of
//! `words_vectors.json` are read here and by Vitest (`modules/log/log-words-vectors.test.ts`).

use serde::Deserialize;

use super::words::{action_text, line_text, object_text};
use super::{AuditAction, AuditObject};
use crate::commands::runs::LogVar;
use crate::notify::Lang;

#[derive(Deserialize)]
struct LineCase {
    event: String,
    vars: Vec<LogVar>,
    target: Option<String>,
    en: String,
    ru: String,
}

#[derive(Deserialize)]
struct ActionCase {
    action: AuditAction,
    en: String,
    ru: String,
}

#[derive(Deserialize)]
struct ObjectCase {
    object: AuditObject,
    en: String,
    ru: String,
}

#[derive(Deserialize)]
struct Vectors {
    lines: Vec<LineCase>,
    actions: Vec<ActionCase>,
    objects: Vec<ObjectCase>,
}

fn vectors() -> Vectors {
    serde_json::from_str(include_str!("words_vectors.json")).expect("the shared cases")
}

fn both<'a>(en: &'a str, ru: &'a str) -> [(Lang, &'a str); 2] {
    [(Lang::En, en), (Lang::Ru, ru)]
}

#[test]
fn a_line_reads_as_the_screen_writes_it() {
    for case in vectors().lines {
        for (lang, expected) in both(&case.en, &case.ru) {
            let text = line_text(lang, &case.event, &case.vars, case.target.as_deref());
            assert_eq!(text, expected, "{} {lang:?}", case.event);
        }
    }
}

#[test]
fn an_audit_record_reads_as_the_screen_writes_it() {
    let vectors = vectors();
    for case in vectors.actions {
        for (lang, expected) in both(&case.en, &case.ru) {
            assert_eq!(action_text(lang, case.action), expected);
        }
    }
    for case in vectors.objects {
        for (lang, expected) in both(&case.en, &case.ru) {
            assert_eq!(
                object_text(lang, &case.object),
                expected,
                "{:?}",
                case.object
            );
        }
    }
}
