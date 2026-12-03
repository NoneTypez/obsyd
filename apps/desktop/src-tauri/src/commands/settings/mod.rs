//! The settings (S01, S02, S04): the language of the interface, the own sources of the networks, and security.

mod backup;
mod language;
mod security;
pub(crate) mod sources;

pub use backup::{
    BackupError, BackupSaved, check_export_password, export_backup_file, kept_events,
    replace_from_backup, replace_with, write_backup_with,
};
pub use language::{
    InterfaceLanguage, PrefsPath, SettingsError, get_language, set_language, starting_notices,
};
pub use security::{
    change_password, change_password_with, issue_recovery_key, issue_recovery_key_with,
    load_auto_lock, set_auto_lock_minutes,
};
pub use sources::{
    CheckedSource, NetworkSourceRow, SourceCheck, SourceDraft, SourceError, SourceMode,
    check_network_source, check_source, forget_checked_source, list_network_sources,
    load_source_keys, reveal_source_key, save_checked_source, source_details,
};
pub use sources::{
    check_with as check_source_with, save_with as save_source_with, usage_of as source_usage_of,
};

#[cfg(test)]
mod tests_backup;
