//! The install of a plugin (PL02, ADR 0082): the sidecar checks the folder with the package check of PL06, compares
//! the expected hash whole and writes the checked bytes into `<root>/<id>/<hash>/`; then the core writes the row (a
//! fresh plugin off, an update of the same id keeping its switch) and the audit line in one transaction. A version
//! an update replaced goes from the disk unless a going run is pinned to it (that run removes it when it ends).

use std::path::Path;

use serde_json::{Value, json};

use super::{INSTALL_TIMEOUT, PluginPins, SHORT_TIMEOUT, SidecarCall};
use crate::db::{ActivityLog, Database, DbError, InstallKind, PluginInstall, Plugins};

/// What is wrong with a package, as the check of PL06 reports it: a code PL04 maps to the catalog, and where.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PackageProblem {
    pub code: String,
    pub path: Option<String>,
    pub line: Option<u32>,
    pub field: Option<String>,
}

/// Why an install or a run of a plugin did not happen. No variant carries a value of the package or a path.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PluginError {
    /// The package was refused: every problem the check found (a hash that is not the expected one is one).
    Package(Vec<PackageProblem>),
    NoSidecar,
    /// The sidecar answered with something that is not a result.
    Malformed,
    Locked,
    Storage,
    UnknownPlugin,
    /// The run is not a run of a plugin.
    NotAPluginRun,
}

impl From<DbError> for PluginError {
    fn from(error: DbError) -> Self {
        match error {
            DbError::Closed => Self::Locked,
            DbError::NotFound => Self::UnknownPlugin,
            _ => Self::Storage,
        }
    }
}

pub struct InstallRequest<'a> {
    pub source: &'a Path,
    pub root: &'a Path,
    pub expected_hash: Option<&'a str>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstallResult {
    pub plugin_id: String,
    pub key: String,
    pub version: String,
    pub hash: String,
    pub enabled: bool,
    pub kind: InstallKind,
    pub files: u64,
}

fn text(value: &Value, field: &str) -> Result<String, PluginError> {
    value
        .get(field)
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or(PluginError::Malformed)
}

fn problems(reply: &Value) -> Result<Vec<PackageProblem>, PluginError> {
    let list = reply
        .get("problems")
        .and_then(Value::as_array)
        .ok_or(PluginError::Malformed)?;
    list.iter()
        .map(|problem| {
            let optional = |field: &str| {
                problem
                    .get(field)
                    .and_then(Value::as_str)
                    .map(str::to_owned)
            };
            Ok(PackageProblem {
                code: text(problem, "code")?,
                path: optional("path"),
                line: problem
                    .get("line")
                    .and_then(Value::as_u64)
                    .and_then(|line| u32::try_from(line).ok()),
                field: optional("field"),
            })
        })
        .collect()
}

/// The row an accepted package writes, read from the sidecar's answer.
fn install_of(reply: &Value) -> Result<(PluginInstall, u64), PluginError> {
    let manifest = reply.get("manifest").ok_or(PluginError::Malformed)?;
    let key = text(manifest, "id")?;
    let name = manifest
        .get("name")
        .and_then(Value::as_str)
        .map_or_else(|| key.clone(), str::to_owned);
    let install = PluginInstall {
        name,
        version: text(manifest, "version")?,
        code_hash: text(reply, "hash")?,
        manifest: manifest.to_string(),
        key,
    };
    let valid =
        install.code_hash.len() == 64 && install.code_hash.bytes().all(|b| b.is_ascii_hexdigit());
    let files = reply
        .get("files")
        .and_then(Value::as_u64)
        .ok_or(PluginError::Malformed)?;
    if !valid {
        return Err(PluginError::Malformed);
    }
    Ok((install, files))
}

fn path_text(path: &Path) -> Result<&str, PluginError> {
    path.to_str().ok_or(PluginError::Malformed)
}

/// Writes the row and the audit line of an accepted package in one transaction.
fn record(
    database: &Database,
    install: &PluginInstall,
    files: u64,
) -> Result<crate::db::Installed, PluginError> {
    let batch = database.begin_batch()?;
    let done = Plugins::new(database.clone()).install(install)?;
    let action = match done.kind {
        InstallKind::New => "install",
        InstallKind::Updated { .. } => "update",
        InstallKind::Same => "reinstall",
    };
    let details = format!(
        "plugin={}; version={}; files={files}",
        done.id, install.version
    );
    ActivityLog::new(database.clone()).append("plugins", action, &details)?;
    batch.commit()?;
    Ok(done)
}

/// Installs the plugin of the folder `source` into `root`; a refusal writes nothing.
pub fn install_plugin_with(
    database: &Database,
    call: SidecarCall<'_>,
    pins: &PluginPins,
    request: &InstallRequest<'_>,
) -> Result<InstallResult, PluginError> {
    let mut params =
        json!({ "source": path_text(request.source)?, "root": path_text(request.root)? });
    if let Some(expected) = request.expected_hash {
        params["expectedHash"] = json!(expected);
    }
    let reply =
        call("plugin.install", params, INSTALL_TIMEOUT).map_err(|_| PluginError::NoSidecar)?;
    if reply.get("ok").and_then(Value::as_bool) != Some(true) {
        return Err(PluginError::Package(problems(&reply)?));
    }
    let (install, files) = install_of(&reply)?;
    let done = record(database, &install, files)?;
    if let InstallKind::Updated { previous_hash } = &done.kind
        && !pins.in_use(&install.key, previous_hash)
    {
        remove_version(call, request.root, &install.key, previous_hash);
    }
    let enabled = Plugins::new(database.clone()).get(&done.id)?.enabled;
    Ok(InstallResult {
        plugin_id: done.id,
        key: install.key,
        version: install.version,
        hash: install.code_hash,
        enabled,
        kind: done.kind,
        files,
    })
}

/// Asks the sidecar to remove a version folder; a failure leaves the folder for a later removal.
pub(super) fn remove_version(call: SidecarCall<'_>, root: &Path, key: &str, hash: &str) {
    if let Some(root) = root.to_str() {
        let params = json!({ "root": root, "key": key, "hash": hash });
        drop(call("plugin.remove", params, SHORT_TIMEOUT));
    }
}
