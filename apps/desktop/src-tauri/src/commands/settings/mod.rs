//! The settings (S01, S02): the language of the interface, and the own sources of the networks.

mod language;
pub(crate) mod sources;

pub use language::{
    InterfaceLanguage, PrefsPath, SettingsError, get_language, set_language, starting_notices,
};
pub use sources::{
    CheckedSource, NetworkSourceRow, SourceCheck, SourceDraft, SourceError, SourceMode,
    check_network_source, check_source, forget_checked_source, list_network_sources,
    load_source_keys, reveal_source_key, save_checked_source, source_details,
};
pub use sources::{
    check_with as check_source_with, save_with as save_source_with, usage_of as source_usage_of,
};
