//! System notifications of the ends of runs (RN05, ADR 0090): the core shows them through the Rust API of
//! `tauri-plugin-notification`, so the window has no `notification:*` permission and shows none itself. A notice
//! goes out when the window cannot show its toast: it is not in front, or the vault is locked (no shell then).
//! The window tells its language; until then the words are English.

use std::sync::{Mutex, PoisonError};

use serde::Deserialize;
use specta::Type;
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;
use crate::notify::{Lang, Notice, notice_of, should_show};
use crate::runs::{RunBook, RunEnd};
use crate::vault::VaultState;

/// The language of the window.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum NoticeLanguage {
    En,
    Ru,
}

impl From<NoticeLanguage> for Lang {
    fn from(lang: NoticeLanguage) -> Self {
        match lang {
            NoticeLanguage::En => Self::En,
            NoticeLanguage::Ru => Self::Ru,
        }
    }
}

/// The language the notices are written in (managed state).
#[derive(Default)]
pub struct NoticeLang(Mutex<Lang>);

impl NoticeLang {
    pub fn set(&self, lang: Lang) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = lang;
    }

    pub fn get(&self) -> Lang {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The window's language for the words of the notices.
#[tauri::command]
#[specta::specta]
pub fn set_notice_language(app: AppHandle, lang: NoticeLanguage) {
    app.state::<NoticeLang>().set(lang.into());
}

fn unlocked(app: &AppHandle) -> bool {
    let (state, events) = app.state::<VaultHandle>().call(|vault| vault.status());
    emit_events(app, events);
    matches!(state, Ok(VaultState::Unlocked))
}

fn focused(app: &AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|window| window.is_focused().ok())
        .unwrap_or(false)
}

fn show(app: &AppHandle, notice: &Notice) {
    // The system may refuse (notifications turned off): nothing is retried, nothing is said.
    let _ = app
        .notification()
        .builder()
        .title(&notice.title)
        .body(&notice.body)
        .show();
}

/// The book tells the core how every run of a project ended; the notice is worded and shown on a thread of its
/// own, as the end is heard while its caller may hold the vault.
pub fn listen_notices(app: &AppHandle) {
    let handle = app.clone();
    app.state::<RunBook>().on_end(move |end: &RunEnd| {
        let Some(notice) = notice_of(end, handle.state::<NoticeLang>().get()) else {
            return;
        };
        let app = handle.clone();
        tauri::async_runtime::spawn_blocking(move || {
            if should_show(focused(&app), unlocked(&app)) {
                show(&app, &notice);
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_language_starts_english_and_follows_the_window() {
        let lang = NoticeLang::default();
        assert_eq!(lang.get(), Lang::En);
        lang.set(NoticeLanguage::Ru.into());
        assert_eq!(lang.get(), Lang::Ru);
    }
}
