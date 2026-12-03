//! Editing and deleting a stored proxy (S03, ADR 0099). An edit is checked before it is stored, as a new proxy is
//! (P05): the check is asked outside the vault lock and a working one waits in `CheckedProxy`, marked as the edit of
//! that proxy, for `update_checked_proxy`. The password field keeps (`null`: the core reads the stored one for the
//! check), drops (`""`) or replaces the record; a dropped or replaced record goes in the same transaction, after the
//! row stops pointing at it. A deletion leaves the proxy's profiles without one; it is refused while one of them is
//! in a run that goes on, whose next target would otherwise go out without the proxy.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::flow::{
    Checked, EditOf, audit, check_details, checked, from_checker, from_db, now, open_database,
    result_of, stored,
};
use super::{
    CheckOutcome, CheckTarget, CheckedProxy, Outcome, ProxyCheckResult, ProxyChecker, ProxyDraft,
    ProxyError,
};
use crate::commands::{AppVault, VaultHandle};
use crate::db::{DbError, NewProxy, Proxies, Runs};
use crate::vault::SecretBytes;

/// «Edit proxy»: the new fields of a stored proxy. `password`: `null` keeps the stored one, `""` drops it, text
/// replaces it.
#[derive(Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProxyEdit {
    pub proxy_id: String,
    /// `socks5`, `http` or `https`.
    pub scheme: String,
    pub host: String,
    pub port: u32,
    pub login: Option<String>,
    pub password: Option<String>,
}

impl std::fmt::Debug for ProxyEdit {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ProxyEdit")
            .field("proxy_id", &self.proxy_id)
            .field("password", &"<redacted>")
            .finish_non_exhaustive()
    }
}

/// What «Edit proxy» opens with: the stored fields and the login, and only whether a password is kept.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProxyForm {
    pub id: String,
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub login: Option<String>,
    /// A password record is stored with the proxy.
    pub kept: bool,
}

fn get(proxies: &Proxies, id: &str) -> Result<crate::db::Proxy, ProxyError> {
    match proxies.get(id) {
        Err(DbError::NotFound) => Err(ProxyError::UnknownProxy),
        other => other.map_err(from_db),
    }
}

/// The form of a stored proxy.
pub fn proxy_form_with(vault: &mut AppVault, id: &str) -> Result<ProxyForm, ProxyError> {
    let proxy = get(&Proxies::new(open_database(vault)?), id)?;
    Ok(ProxyForm {
        id: proxy.id,
        scheme: proxy.scheme,
        host: proxy.host,
        port: proxy.port,
        login: proxy.login,
        kept: proxy.secret_id.is_some(),
    })
}

/// Checks the edited proxy (with the stored password when it is kept); a working one waits in `slot`.
pub fn check_edited_with(
    vault: &VaultHandle,
    checker: &dyn ProxyChecker,
    slot: &CheckedProxy,
    target: &CheckTarget,
    edit: ProxyEdit,
) -> Outcome<ProxyCheckResult> {
    let (read, events) = vault.call(|v| Ok(stored(v, &edit.proxy_id)));
    let (database, _, kept) = match read.map_err(ProxyError::from).and_then(|r| r) {
        Ok(read) => read,
        Err(error) => return (Err(error), events),
    };
    let keep = edit.password.is_none();
    let password = match edit.password {
        Some(typed) => Some(typed),
        None => kept.as_ref().map(|p| p.as_str().to_owned()),
    };
    let draft = ProxyDraft {
        scheme: edit.scheme,
        host: edit.host,
        port: edit.port,
        login: edit.login,
        password,
    };
    let (spec, password) = match checked(draft) {
        Ok(checked) => checked,
        Err(error) => return (Err(error), events),
    };
    drop(kept);
    slot.clear();
    let asked = checker.check(&spec, password.as_deref().map(String::as_str), target);
    let id = edit.proxy_id;
    let result = asked.map_err(from_checker).and_then(|outcome| {
        audit(&database, "check", &check_details(&id, &outcome))?;
        if let CheckOutcome::Ok { reply_ms } = outcome {
            *slot.slot() = Some(Checked {
                spec,
                password,
                reply_ms,
                edit: Some(EditOf { id, keep }),
            });
        }
        Ok(result_of(&outcome))
    });
    (result, events)
}

/// Stores the checked edit: the row, its password record (kept, new or none) and the check, in one step.
pub fn update_checked_with(vault: &mut AppVault, slot: &CheckedProxy) -> Result<(), ProxyError> {
    let database = open_database(vault)?;
    let mut held = slot.slot();
    let checked = held.as_ref().ok_or(ProxyError::NothingChecked)?;
    let edit = checked.edit.as_ref().ok_or(ProxyError::NothingChecked)?;
    let proxies = Proxies::new(database.clone());
    let old = get(&proxies, &edit.id)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let (secret_id, word) = match (edit.keep, &checked.password) {
        (true, _) => (
            old.secret_id,
            if old.secret_id.is_some() {
                "kept"
            } else {
                "none"
            },
        ),
        (false, Some(password)) => {
            let bytes = SecretBytes::new(password.as_bytes().to_vec());
            (Some(vault.put_proxy_password(bytes)?), "new")
        }
        (false, None) => (None, "none"),
    };
    let spec = &checked.spec;
    let row = NewProxy {
        scheme: spec.scheme.clone(),
        host: spec.host.clone(),
        port: spec.port,
        login: spec.login.clone(),
        secret_id,
    };
    proxies.update(&edit.id, row).map_err(from_db)?;
    proxies
        .record_check(&edit.id, Some(checked.reply_ms), &now())
        .map_err(from_db)?;
    if let Some(record) = old.secret_id.filter(|_| !edit.keep) {
        vault.delete_secret(record)?;
    }
    let details = format!("proxy={}; scheme={}; password={word}", edit.id, spec.scheme);
    audit(&database, "edit", &details)?;
    batch.commit().map_err(from_db)?;
    *held = None;
    Ok(())
}

/// Deletes the proxy and its password record; its profiles go without a proxy.
pub fn delete_with(vault: &mut AppVault, id: &str) -> Result<(), ProxyError> {
    let database = open_database(vault)?;
    let proxies = Proxies::new(database.clone());
    get(&proxies, id)?;
    let users = proxies.users(id).map_err(from_db)?;
    let busy = Runs::new(database.clone())
        .busy_profiles(&users)
        .map_err(from_db)?;
    if !busy.is_empty() {
        return Err(ProxyError::InActiveRun);
    }
    let batch = database.begin_batch().map_err(from_db)?;
    let deleted = proxies.delete(id).map_err(from_db)?;
    if let Some(record) = deleted.secret_id {
        vault.delete_secret(record)?;
    }
    let password = if deleted.secret_id.is_some() {
        "yes"
    } else {
        "no"
    };
    let details = format!(
        "proxy={id}; profiles={}; password={password}",
        deleted.profiles
    );
    audit(&database, "delete", &details)?;
    batch.commit().map_err(from_db)
}
