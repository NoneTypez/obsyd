//! The words of a notification (RN05, ADR 0090). The plural forms and the numbers are those `Intl` gives for
//! `en-US` and `ru-RU` (written once from Node 26), the texts those of the catalog.

use super::catalog::{plural, text};
use super::plural::{count_text, form};
use super::*;
use crate::db::RunStatus;
use crate::runs::RunEnd;

const NAMES: [u64; 13] = [0, 1, 2, 5, 11, 12, 14, 21, 22, 25, 101, 111, 1000];

#[test]
fn the_plural_forms_are_those_of_intl() {
    let en: Vec<&str> = NAMES.iter().map(|&n| form(Lang::En, n)).collect();
    let ru: Vec<&str> = NAMES.iter().map(|&n| form(Lang::Ru, n)).collect();
    let other = ["other"; 13];
    let mut en_expected = other;
    en_expected[1] = "one";
    assert_eq!(en, en_expected);
    assert_eq!(
        ru,
        [
            "many", "one", "few", "many", "many", "many", "many", "one", "few", "many", "one",
            "many", "many"
        ]
    );
}

#[test]
fn a_count_is_written_as_intl_writes_it() {
    let en: Vec<String> = [999, 1000, 10_000, 123_456]
        .map(|n| count_text(Lang::En, n))
        .into();
    let ru: Vec<String> = [999, 1000, 123_456].map(|n| count_text(Lang::Ru, n)).into();
    assert_eq!(en, ["999", "1,000", "10,000", "123,456"]);
    assert_eq!(ru, ["999", "1\u{a0}000", "123\u{a0}456"]);
}

#[test]
fn a_text_and_a_plural_come_from_the_catalog() {
    assert_eq!(text(Lang::En, "rn.toast.done.title", &[]), "Run finished");
    assert_eq!(
        text(Lang::Ru, "rn.status.limit", &[]),
        "Остановлен по лимиту"
    );
    assert_eq!(
        plural(Lang::Ru, "rn.toast.done.text", 5, &[("run", "R")]),
        "R: все 5 целей выполнены."
    );
    assert_eq!(
        plural(Lang::Ru, "rn.toast.done.text", 21, &[("run", "R")]),
        "R: выполнена 21 цель."
    );
}

fn end(status: RunStatus, plugin: Option<&str>, targets: u32, failed: u32) -> RunEnd {
    RunEnd {
        run: "run-1".to_owned(),
        status,
        project: "Fictional project".to_owned(),
        plugin: plugin.map(str::to_owned),
        targets,
        failed,
    }
}

fn shown(end: &RunEnd, lang: Lang) -> (String, String) {
    let notice = notice_of(end, lang).expect("a notice");
    (notice.title, notice.body)
}

const RUN: &str = "Fictional project · Sample claim";

#[test]
fn a_done_run_says_how_many_targets_are_done() {
    let two = end(RunStatus::Done, Some("Sample claim"), 2, 0);
    assert_eq!(
        shown(&two, Lang::En),
        (
            "Run finished".into(),
            format!("{RUN}: all 2 targets are done.")
        )
    );
    assert_eq!(
        shown(&two, Lang::Ru),
        (
            "Запуск завершён".into(),
            format!("{RUN}: все 2 цели выполнены.")
        )
    );
    let one = end(RunStatus::Done, Some("Sample claim"), 1, 0);
    assert_eq!(shown(&one, Lang::En).1, format!("{RUN}: 1 target is done."));
}

#[test]
fn a_failed_run_says_its_plugin_exited() {
    let failed = end(RunStatus::Failed, Some("Sample claim"), 3, 0);
    assert_eq!(
        shown(&failed, Lang::En),
        (
            "Run failed".into(),
            format!("{RUN}: plugin exited unexpectedly.")
        )
    );
    assert_eq!(
        shown(&failed, Lang::Ru),
        (
            "Сбой запуска".into(),
            format!("{RUN}: плагин неожиданно завершился.")
        )
    );
}

#[test]
fn a_run_done_with_errors_names_the_run_and_counts_the_failed() {
    let errors = end(RunStatus::DoneErrors, Some("Sample claim"), 5, 2);
    assert_eq!(
        shown(&errors, Lang::En),
        (
            "Done with errors".into(),
            format!(
                "{RUN}\nThe run finished, 2 targets failed. Retry them with a new permission or read the log."
            )
        )
    );
    assert_eq!(
        shown(&errors, Lang::Ru).1,
        format!(
            "{RUN}\nЗапуск завершён, не удались 2 цели. Повторите их с новым разрешением или прочитайте журнал."
        )
    );
}

#[test]
fn a_run_stopped_at_a_limit_names_the_run_without_an_amount() {
    let limit = end(RunStatus::Limit, None, 4, 0);
    assert_eq!(
        shown(&limit, Lang::En),
        ("Stopped at limit".into(), "Fictional project · —".into())
    );
    assert_eq!(shown(&limit, Lang::Ru).0, "Остановлен по лимиту");
}

#[test]
fn a_stop_by_the_person_an_interruption_a_start_and_a_pause_say_nothing() {
    for status in [
        RunStatus::Stopped,
        RunStatus::Interrupted,
        RunStatus::Running,
        RunStatus::Paused,
    ] {
        assert_eq!(
            notice_of(&end(status, None, 1, 0), Lang::En),
            None,
            "{status:?}"
        );
    }
}

#[test]
fn a_notice_shows_only_when_its_toast_cannot_be_seen() {
    assert!(!should_show(true, true));
    assert!(should_show(false, true));
    assert!(should_show(true, false));
    assert!(should_show(false, false));
}
