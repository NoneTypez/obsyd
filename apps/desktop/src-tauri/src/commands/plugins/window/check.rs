//! The check before the trust and the install of exactly the checked code (PL04, ADR 0083). The check is sidecar
//! `plugin.inspect` (the package check of PL06, nothing written); the install passes the hash that passed the check
//! as the expected hash, so a folder that changed in between is refused whole and nothing is installed.

use std::path::Path;

use serde_json::{Value, json};

use super::super::install::{problems, text};
use super::super::{
    INSTALL_TIMEOUT, InstallRequest, PluginError, PluginPins, ProblemCode, SidecarCall,
    install_plugin_with,
};
use super::{CheckedPackage, ManifestView, PickedPlugin, PluginCheck, PluginInstalled};
use crate::db::{Database, Plugins};

/// The expected hash as the sidecar takes it: trimmed, 1 to 64 hexadecimal digits in either case.
fn expected_of(expected: Option<&str>) -> Result<Option<&str>, PluginError> {
    let Some(text) = expected.map(str::trim).filter(|text| !text.is_empty()) else {
        return Ok(None);
    };
    let hex = text.len() <= 64 && text.bytes().all(|b| b.is_ascii_hexdigit());
    if hex {
        Ok(Some(text))
    } else {
        Err(PluginError::BadExpectedHash)
    }
}

fn files_of(reply: &Value) -> Result<u32, PluginError> {
    reply
        .get("files")
        .and_then(Value::as_u64)
        .and_then(|files| u32::try_from(files).ok())
        .ok_or(PluginError::Malformed)
}

fn passed(reply: &Value, files: u32, expected: bool) -> Result<CheckedPackage, PluginError> {
    let manifest = reply.get("manifest").ok_or(PluginError::Malformed)?;
    let view: ManifestView =
        serde_json::from_value(manifest.clone()).map_err(|_| PluginError::Malformed)?;
    let hash = text(reply, "hash")?;
    if view.id.is_empty() || hash.len() != 64 {
        return Err(PluginError::Malformed);
    }
    Ok(CheckedPackage {
        name: view.name.unwrap_or_else(|| view.id.clone()),
        key: view.id,
        version: view.version,
        description: view.description,
        kind: view.kind,
        requests: view.requests,
        hash,
        files,
        expected,
    })
}

fn answer(reply: &Value, expected: bool) -> Result<PluginCheck, PluginError> {
    let files = files_of(reply)?;
    if reply.get("ok").and_then(Value::as_bool) == Some(true) {
        return Ok(PluginCheck::Passed(passed(reply, files, expected)?));
    }
    let problems = problems(reply)?;
    let mismatch = matches!(problems.as_slice(), [one] if one.code == ProblemCode::HashMismatch);
    if mismatch {
        let computed = text(reply, "hash")?;
        return Ok(PluginCheck::Mismatch { computed, files });
    }
    Ok(PluginCheck::Refused { problems, files })
}

/// Checks the chosen folder; a pass is remembered with its hash for the install, anything else drops it.
pub fn check_with(
    picked: &PickedPlugin,
    call: SidecarCall<'_>,
    expected: Option<&str>,
) -> Result<PluginCheck, PluginError> {
    let path = picked.path().ok_or(PluginError::NoFolder)?;
    let expected = expected_of(expected)?;
    let source = path.to_str().ok_or(PluginError::Malformed)?;
    let mut params = json!({ "source": source });
    if let Some(expected) = expected {
        params["expectedHash"] = json!(expected);
    }
    picked.set_checked(None);
    let reply =
        call("plugin.inspect", params, INSTALL_TIMEOUT).map_err(|_| PluginError::NoSidecar)?;
    let check = answer(&reply, expected.is_some())?;
    if let PluginCheck::Passed(package) = &check {
        picked.set_checked(Some(package.hash.clone()));
    }
    Ok(check)
}

/// Installs the folder that passed the check, expecting its hash; the folder is forgotten after a success.
pub fn install_with(
    database: &Database,
    call: SidecarCall<'_>,
    pins: &PluginPins,
    root: &Path,
    picked: &PickedPlugin,
) -> Result<PluginInstalled, PluginError> {
    let (source, hash) = picked.checked().ok_or(PluginError::NoFolder)?;
    let request = InstallRequest {
        source: &source,
        root,
        expected_hash: Some(&hash),
    };
    let done = match install_plugin_with(database, call, pins, &request) {
        Err(PluginError::Package(_)) => {
            picked.set_checked(None);
            return Err(PluginError::Changed);
        }
        other => other?,
    };
    picked.forget();
    let name = Plugins::new(database.clone()).get(&done.plugin_id)?.name;
    Ok(PluginInstalled {
        id: done.plugin_id,
        name,
        enabled: done.enabled,
    })
}
