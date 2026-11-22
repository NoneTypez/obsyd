//! Import of key lines from a `.txt` file (W04, ADR 0045). The core shows the "Open" dialog, keeps the path and
//! reads the file; the window gets the file name, the number of lines, progress counts and a report of line
//! numbers with reasons. No line of the file leaves the core.

mod commands;
mod detect;
mod file;
mod run;

pub use commands::{
    ImportCancel, cancel_import, delete_key_file, forget_key_file, import_key_file, pick_key_file,
};
pub use file::{KeyFileInfo, PickedKeyFile};
pub use run::{ImportProgress, ImportSummary, import_lines_with};

#[cfg(test)]
use file::{delete_with, pick_with, read_picked};
#[cfg(test)]
use run::import_text_with;

#[cfg(test)]
mod detect_tests;
#[cfg(test)]
mod network_tests;
#[cfg(test)]
mod tests;
