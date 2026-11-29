//! System notifications (RN05, ADR 0090): the end of a run of a project in the words of the string catalog, on
//! the window's language. Only the names of the project and plugin, the number of targets and the status reach
//! the text: never a target, an address, an amount or a secret. The Tauri part lives in `commands::notices`.

mod catalog;
mod notice;
mod plural;

pub use notice::{Notice, notice_of, should_show};

/// The language of the text (the window tells the core its own).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Lang {
    #[default]
    En,
    Ru,
}

#[cfg(test)]
mod tests;
