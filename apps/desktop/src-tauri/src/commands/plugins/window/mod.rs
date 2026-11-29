//! The plugins of the window (PL04, ADR 0083): the list, the install wizard over a folder the core chose with the
//! system dialog (the window never sees the path), the check before the person trusts the code, the switch and the
//! deletion. The install writes exactly the bytes whose hash the person saw: the hash that passed the check is the
//! expected hash of the install, so a folder changed in between installs nothing (`Changed`).

mod check;
mod commands;
mod manage;
mod page;
mod pick;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_manage;
#[cfg(test)]
mod tests_page;

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use specta::Type;

use super::PackageProblem;

pub use check::{check_with, install_with};
pub use commands::{
    check_plugin_folder, delete_plugin, forget_plugin_folder, install_plugin, list_plugins,
    pick_plugin_folder, plugin_page, set_plugin_enabled,
};
pub use manage::{delete_with, list_with, set_enabled_with};
pub use page::{PluginPage, page_with};
pub use pick::{PickedPlugin, pick_with};

/// The folder of installed plugins, `<app data>/plugins` (ADR 0080 p. 7).
pub struct PluginRoot(pub PathBuf);

/// The folder of the profiles' browsers, `<app data>/browser` (PL03, ADR 0093): one folder per profile, by its id.
pub struct BrowserRoot(pub PathBuf);

/// The chosen folder as the window shows it: its name and its regular files (hidden ones left out, as the check does).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginFolderInfo {
    pub name: String,
    pub files: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PluginKind {
    #[default]
    Task,
    Adapter,
}

/// What a plugin asks the host for (ADR 0080 p. 4).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PluginRequest {
    Network,
    Browser,
    Signing,
    Exchange,
}

/// A package that passed the check: what the confirmation shows, the hash whole.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CheckedPackage {
    pub key: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub kind: PluginKind,
    pub requests: Vec<PluginRequest>,
    pub hash: String,
    pub files: u32,
    /// The person entered an expected hash and it matched.
    pub expected: bool,
}

/// The three answers of the check: passed, refused with its problems, or a hash that is not the entered one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub enum PluginCheck {
    Passed(CheckedPackage),
    Refused {
        problems: Vec<PackageProblem>,
        files: u32,
    },
    Mismatch {
        computed: String,
        files: u32,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginInstalled {
    pub id: String,
    pub name: String,
    pub enabled: bool,
}

/// One plugin of the list: the whole code hash, what the manifest says, and the projects whose tasks use it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginRow {
    pub id: String,
    pub key: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub hash: String,
    pub kind: PluginKind,
    pub requests: Vec<PluginRequest>,
    pub enabled: bool,
    pub used_in: u32,
    pub installed_at: String,
    /// The last adapter test: none until E09.
    pub tested_at: Option<String>,
}

/// The fields of a manifest the window shows; the check of PL06 has judged them already.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct ManifestView {
    id: String,
    name: Option<String>,
    version: String,
    description: String,
    kind: PluginKind,
    requests: Vec<PluginRequest>,
}
