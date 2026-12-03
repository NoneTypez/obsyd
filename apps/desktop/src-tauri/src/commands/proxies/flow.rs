//! The flows behind the proxy commands (P05, ADR 0072). A check is asked outside the vault lock — it may take 10 s and
//! the vault must keep ticking — so a flow reads what it needs under the lock (the database handle, the password of a
//! stored proxy), lets go, asks the sidecar and writes through the handle afterwards.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use zeroize::Zeroizing;

use super::{
    CheckOutcome, CheckTarget, CheckerError, Outcome, ProxyCheckResult, ProxyChecker, ProxyDraft,
    ProxyError, ProxyRow, ProxySpec,
};
use crate::commands::profiles::proxy_state;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{ActivityLog, Database, DbError, NewProxy, Profiles, Proxies, iso_utc};
use crate::vault::{SecretBytes, VaultState};

const SCHEMES: [&str; 3] = ["socks5", "http", "https"];
/// The longest host name (RFC 1035).
const MAX_HOST: usize = 253;
/// Login and password are one byte of length each in SOCKS5 (RFC 1929).
const MAX_CREDENTIAL: usize = 255;

/// A proxy that passed its check, kept until «Save proxy», «Cancel» or the next check. Nothing is on disk.
#[derive(Default)]
pub struct CheckedProxy(Mutex<Option<Checked>>);

pub(super) struct Checked {
    pub(super) spec: ProxySpec,
    pub(super) password: Option<Zeroizing<String>>,
    pub(super) reply_ms: u32,
    /// An edit of a stored proxy (S03), saved only by `update_checked_proxy`; `None` for a new proxy.
    pub(super) edit: Option<EditOf>,
}

/// The stored proxy an edit is for, and whether its password record stays as it is.
pub(super) struct EditOf {
    pub(super) id: String,
    pub(super) keep: bool,
}

impl CheckedProxy {
    pub(super) fn slot(&self) -> MutexGuard<'_, Option<Checked>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn holds(&self) -> bool {
        self.slot().is_some()
    }

    pub fn clear(&self) {
        *self.slot() = None;
    }
}

pub(super) fn from_db(error: DbError) -> ProxyError {
    match error {
        DbError::Closed => ProxyError::Locked,
        _ => ProxyError::Storage,
    }
}

pub(super) fn now() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX));
    iso_utc(ms)
}

pub(super) fn open_database(vault: &mut AppVault) -> Result<Database, ProxyError> {
    match vault.status()? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(ProxyError::Locked),
    }
}

pub(super) fn audit(database: &Database, action: &str, details: &str) -> Result<(), ProxyError> {
    ActivityLog::new(database.clone())
        .append("proxies", action, details)
        .map(|_| ())
        .map_err(from_db)
}

fn host_of(host: &str) -> Result<String, ProxyError> {
    let host = host.trim();
    let host = host
        .strip_prefix('[')
        .and_then(|h| h.strip_suffix(']'))
        .unwrap_or(host);
    let bad = |c: char| c.is_whitespace() || c.is_control() || c == '/' || c == '@';
    if host.is_empty() || host.len() > MAX_HOST || host.chars().any(bad) {
        return Err(ProxyError::InvalidHost);
    }
    Ok(host.to_owned())
}

/// Trims and checks a draft; nothing is asked or stored before this passes.
pub(super) fn checked(
    draft: ProxyDraft,
) -> Result<(ProxySpec, Option<Zeroizing<String>>), ProxyError> {
    let password = Zeroizing::new(draft.password.unwrap_or_default());
    let scheme = SCHEMES
        .into_iter()
        .find(|s| *s == draft.scheme)
        .ok_or(ProxyError::InvalidScheme)?;
    let host = host_of(&draft.host)?;
    let port = u16::try_from(draft.port)
        .ok()
        .filter(|p| *p >= 1)
        .ok_or(ProxyError::InvalidPort)?;
    let login = draft
        .login
        .map(|l| l.trim().to_owned())
        .filter(|l| !l.is_empty());
    if login.as_ref().is_some_and(|l| l.len() > MAX_CREDENTIAL) {
        return Err(ProxyError::InvalidLogin);
    }
    if password.len() > MAX_CREDENTIAL {
        return Err(ProxyError::InvalidPassword);
    }
    if !password.is_empty() && login.is_none() {
        return Err(ProxyError::InvalidLogin);
    }
    let spec = ProxySpec {
        scheme: scheme.to_owned(),
        host,
        port,
        login,
    };
    Ok((spec, (!password.is_empty()).then_some(password)))
}

pub(super) fn from_checker(error: CheckerError) -> ProxyError {
    match error {
        CheckerError::NoSidecar => ProxyError::SidecarUnavailable,
        CheckerError::Malformed => ProxyError::Storage,
    }
}

/// The log line of a check: `ok` with its time, or `fail` with its reason.
pub(super) fn check_details(proxy: &str, outcome: &CheckOutcome) -> String {
    match outcome {
        CheckOutcome::Ok { reply_ms } => format!("proxy={proxy}; result=ok; ms={reply_ms}"),
        CheckOutcome::Fail { reason } => format!("proxy={proxy}; result=fail; reason={reason}"),
    }
}

pub(super) fn result_of(outcome: &CheckOutcome) -> ProxyCheckResult {
    match outcome {
        CheckOutcome::Ok { reply_ms } => ProxyCheckResult {
            ok: true,
            reply_ms: Some(*reply_ms),
        },
        CheckOutcome::Fail { .. } => ProxyCheckResult {
            ok: false,
            reply_ms: None,
        },
    }
}

/// Every proxy in the order it was added.
pub fn list_with(vault: &mut AppVault) -> Result<Vec<ProxyRow>, ProxyError> {
    let database = open_database(vault)?;
    let rows = Proxies::new(database).list().map_err(from_db)?;
    Ok(rows
        .into_iter()
        .map(|row| ProxyRow {
            id: row.id,
            scheme: row.scheme,
            host: row.host,
            port: row.port,
            state: proxy_state(true, row.check),
            reply_ms: row.check.and_then(|c| c.reply_ms),
            profiles: row.profiles,
        })
        .collect())
}

/// Checks a proxy that is not stored yet; a working one waits in `slot` for «Save proxy».
pub fn check_new_with(
    vault: &VaultHandle,
    checker: &dyn ProxyChecker,
    slot: &CheckedProxy,
    target: &CheckTarget,
    draft: ProxyDraft,
) -> Outcome<ProxyCheckResult> {
    let (spec, password) = match checked(draft) {
        Ok(checked) => checked,
        Err(error) => return (Err(error), Vec::new()),
    };
    let (database, events) = vault.call(|v| Ok(open_database(v)));
    let database = match database.map_err(ProxyError::from).and_then(|d| d) {
        Ok(database) => database,
        Err(error) => return (Err(error), events),
    };
    slot.clear();
    let asked = checker.check(&spec, password.as_deref().map(String::as_str), target);
    let result = asked.map_err(from_checker).and_then(|outcome| {
        audit(&database, "check", &check_details("new", &outcome))?;
        if let CheckOutcome::Ok { reply_ms } = outcome {
            *slot.slot() = Some(Checked {
                spec,
                password,
                reply_ms,
                edit: None,
            });
        }
        Ok(result_of(&outcome))
    });
    (result, events)
}

/// Stores the checked proxy (its password in the vault) with its check and points the profile at it, in one step.
pub fn save_checked_with(
    vault: &mut AppVault,
    slot: &CheckedProxy,
    profile_id: Option<&str>,
) -> Result<String, ProxyError> {
    let database = open_database(vault)?;
    let mut held = slot.slot();
    let checked = held
        .as_ref()
        .filter(|c| c.edit.is_none())
        .ok_or(ProxyError::NothingChecked)?;
    if let Some(profile) = profile_id {
        match Profiles::new(database.clone()).get(profile) {
            Err(DbError::NotFound) => return Err(ProxyError::UnknownProfile),
            other => other.map_err(from_db)?,
        };
    }
    let batch = database.begin_batch().map_err(from_db)?;
    let secret_id = match &checked.password {
        Some(password) => {
            Some(vault.put_proxy_password(SecretBytes::new(password.as_bytes().to_vec()))?)
        }
        None => None,
    };
    let proxies = Proxies::new(database.clone());
    let spec = &checked.spec;
    let id = proxies
        .add(NewProxy {
            scheme: spec.scheme.clone(),
            host: spec.host.clone(),
            port: spec.port,
            login: spec.login.clone(),
            secret_id,
        })
        .map_err(from_db)?;
    proxies
        .record_check(&id, Some(checked.reply_ms), &now())
        .map_err(from_db)?;
    if let Some(profile) = profile_id {
        proxies.assign(profile, Some(&id)).map_err(from_db)?;
    }
    let password = if secret_id.is_some() { "yes" } else { "no" };
    let owner = profile_id.unwrap_or("none");
    let details = format!(
        "proxy={id}; profile={owner}; scheme={}; password={password}",
        spec.scheme
    );
    audit(&database, "add", &details)?;
    batch.commit().map_err(from_db)?;
    *held = None;
    Ok(id)
}

/// The proxy and its password read under the lock, for one check.
pub(super) fn stored(
    vault: &mut AppVault,
    id: &str,
) -> Result<(Database, ProxySpec, Option<Zeroizing<String>>), ProxyError> {
    let database = open_database(vault)?;
    let proxy = match Proxies::new(database.clone()).get(id) {
        Err(DbError::NotFound) => return Err(ProxyError::UnknownProxy),
        other => other.map_err(from_db)?,
    };
    let password = proxy
        .secret_id
        .map(|s| vault.proxy_password(s))
        .transpose()?;
    let spec = ProxySpec {
        scheme: proxy.scheme,
        host: proxy.host,
        port: proxy.port,
        login: proxy.login,
    };
    Ok((database, spec, password))
}

/// Checks a stored proxy with the password from the vault and keeps the result with it.
pub fn check_stored_with(
    vault: &VaultHandle,
    checker: &dyn ProxyChecker,
    target: &CheckTarget,
    id: &str,
) -> Outcome<ProxyCheckResult> {
    let (read, events) = vault.call(|v| Ok(stored(v, id)));
    let (database, spec, password) = match read.map_err(ProxyError::from).and_then(|r| r) {
        Ok(read) => read,
        Err(error) => return (Err(error), events),
    };
    let asked = checker.check(&spec, password.as_deref().map(String::as_str), target);
    drop(password);
    let result = asked.map_err(from_checker).and_then(|outcome| {
        let batch = database.begin_batch().map_err(from_db)?;
        let reply_ms = match outcome {
            CheckOutcome::Ok { reply_ms } => Some(reply_ms),
            CheckOutcome::Fail { .. } => None,
        };
        Proxies::new(database.clone())
            .record_check(id, reply_ms, &now())
            .map_err(from_db)?;
        audit(&database, "check", &check_details(id, &outcome))?;
        batch.commit().map_err(from_db)?;
        Ok(result_of(&outcome))
    });
    (result, events)
}

/// Points the profile at a proxy, or at none.
pub fn assign_with(
    vault: &mut AppVault,
    profile_id: &str,
    proxy_id: Option<&str>,
) -> Result<(), ProxyError> {
    let database = open_database(vault)?;
    let proxies = Proxies::new(database.clone());
    if let Some(proxy) = proxy_id {
        match proxies.get(proxy) {
            Err(DbError::NotFound) => return Err(ProxyError::UnknownProxy),
            other => other.map_err(from_db)?,
        };
    }
    let batch = database.begin_batch().map_err(from_db)?;
    match proxies.assign(profile_id, proxy_id) {
        Err(DbError::NotFound) => return Err(ProxyError::UnknownProfile),
        other => other.map_err(from_db)?,
    }
    let details = format!("profile={profile_id}; proxy={}", proxy_id.unwrap_or("none"));
    audit(&database, "assign", &details)?;
    batch.commit().map_err(from_db)
}
