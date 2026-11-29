//! Which end of a run says something and in what words (the toasts of RN02 say the same): done and failed with the
//! reference's toast words, done with errors and stopped at a limit with the run card's status. A stop the person
//! made and a run cut short by a restart say nothing. No amount: the spend sentence stays on the card.

use super::Lang;
use super::catalog::{plural, text};
use crate::db::RunStatus;
use crate::runs::RunEnd;

/// The title and the body of a system notification.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notice {
    pub title: String,
    pub body: String,
}

/// `project · plugin`, the run's name as the window writes it (`lg.none` without a plugin).
fn run_name(end: &RunEnd, lang: Lang) -> String {
    let plugin = end
        .plugin
        .clone()
        .unwrap_or_else(|| text(lang, "lg.none", &[]));
    format!("{} · {plugin}", end.project)
}

/// The notice of how a run of a project ended, or none.
pub fn notice_of(end: &RunEnd, lang: Lang) -> Option<Notice> {
    let run = run_name(end, lang);
    let vars = [("run", run.as_str())];
    let (title, body) = match end.status {
        RunStatus::Done => (
            text(lang, "rn.toast.done.title", &[]),
            plural(lang, "rn.toast.done.text", end.targets.into(), &vars),
        ),
        RunStatus::Failed => (
            text(lang, "rn.toast.failed.title", &[]),
            text(lang, "rn.toast.failed.text", &vars),
        ),
        RunStatus::DoneErrors => (
            text(lang, "rn.status.doneErr", &[]),
            format!(
                "{run}\n{}",
                plural(lang, "rn.b.doneErr", end.failed.into(), &[])
            ),
        ),
        RunStatus::Limit => (text(lang, "rn.status.limit", &[]), run),
        _ => return None,
    };
    Some(Notice { title, body })
}

/// Whether the system shows the notice: not while the window has the focus and the vault is open, as its toast
/// is seen then.
pub fn should_show(focused: bool, unlocked: bool) -> bool {
    !(focused && unlocked)
}
