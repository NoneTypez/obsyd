//! Check, save and show the key of a network's source (S02, ADR 0097). A check is asked outside the vault lock — it
//! may take 10 s — so it reads what it needs under the lock, lets go and asks; a source that answers waits in
//! `CheckedSource` (its key in `Zeroizing`) for «Save», as a checked proxy does (P05).

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Instant;

use zeroize::Zeroizing;

use super::rows::{default_url, from_db, open_database, source_of};
use super::{Outcome, SourceCheck, SourceDraft, SourceError, SourceMode};
use crate::commands::net::services::{KeyRefusal, placeholder_in, valid_url, with_key};
use crate::commands::net::{Source, SourceKeys, SourceKind};
use crate::commands::{AppVault, RevealedKey, VaultHandle};
use crate::db::{ActivityLog, ChainSources, Database, OwnSource};
use crate::vault::{PasswordInput, SecretBytes, SecretKind, VaultError};

/// What a check does with the stored key: keep it, drop it, or take a new one.
enum KeyChange {
    Keep,
    Drop,
    New(Zeroizing<String>),
}

fn key_change(api_key: Option<String>) -> KeyChange {
    match api_key {
        None => KeyChange::Keep,
        Some(text) if text.is_empty() => KeyChange::Drop,
        Some(text) => KeyChange::New(Zeroizing::new(text)),
    }
}

struct Checked {
    network: String,
    /// `None` for «Default».
    rpc_url: Option<String>,
    key: KeyChange,
}

/// A source that passed its check, kept until «Save», «Cancel» or the next check. Nothing is on disk.
#[derive(Default)]
pub struct CheckedSource(Mutex<Option<Checked>>);

impl CheckedSource {
    fn slot(&self) -> MutexGuard<'_, Option<Checked>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn holds(&self) -> bool {
        self.slot().is_some()
    }

    pub fn clear(&self) {
        *self.slot() = None;
    }
}

fn refused(refusal: KeyRefusal) -> SourceError {
    match refusal {
        KeyRefusal::NoPlace => SourceError::KeyNoPlace,
        KeyRefusal::Invalid => SourceError::KeyInvalid,
    }
}

/// The address to ask: the draft's own with the key it would keep, or the default one.
fn address_of(
    keys: &SourceKeys,
    draft: &SourceDraft,
    key: &KeyChange,
) -> Result<Option<String>, SourceError> {
    if draft.mode == SourceMode::Default {
        return Ok(None);
    }
    let url = draft.rpc_url.as_deref().map(str::trim).unwrap_or_default();
    let placeholder = placeholder_in(url);
    let plain = url.replace(crate::commands::net::services::PLACEHOLDER, "key");
    if !valid_url(&plain) {
        return Err(SourceError::BadUrl);
    }
    let kept = || {
        let stored = keys.address(&draft.network, url.to_owned());
        (stored != url).then_some(stored)
    };
    let asked = match key {
        KeyChange::New(text) => Some(with_key(url, text).map_err(refused)?),
        KeyChange::Keep => kept(),
        KeyChange::Drop => None,
    };
    if asked.is_none() && placeholder {
        return Err(SourceError::NoKey);
    }
    Ok(Some(asked.unwrap_or_else(|| url.to_owned())))
}

/// The source of the network with the address to try in place of its own.
fn candidate(source: Source, address: String) -> Source {
    let history_url = match source.kind {
        SourceKind::Evm => source.history_url,
        _ => Some(address.clone()),
    };
    Source {
        rpc_url: address,
        history_url,
        ..source
    }
}

fn ask_timed(ask: &dyn Fn(&Source) -> bool, source: &Source) -> Result<u32, SourceError> {
    let started = Instant::now();
    if !ask(source) {
        return Err(SourceError::NoAnswer);
    }
    Ok(u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX))
}

/// Checks a draft as the monitor asks its network; a source that answers waits in `slot` for «Save».
pub fn check_with(
    vault: &VaultHandle,
    ask: &dyn Fn(&Source) -> bool,
    slot: &CheckedSource,
    keys: &SourceKeys,
    draft: SourceDraft,
) -> Outcome<SourceCheck> {
    slot.clear();
    let (prepared, events) = vault.call(|v| {
        Ok(open_database(v).and_then(|database| {
            let key = key_change(draft.api_key.clone());
            let address = address_of(keys, &draft, &key)?;
            let source = source_of(&database, keys, &draft.network)?;
            let asked = match &address {
                Some(address) => address.clone(),
                None => default_url(&database, &draft.network)?,
            };
            Ok((candidate(source, asked), address, key))
        }))
    });
    let (source, address, key) = match prepared.map_err(SourceError::from).and_then(|p| p) {
        Ok(prepared) => prepared,
        Err(error) => return (Err(error), events),
    };
    let result = ask_timed(ask, &source).map(|reply_ms| {
        let rpc_url = draft.rpc_url.as_deref().map(str::trim).map(str::to_owned);
        *slot.slot() = Some(Checked {
            network: draft.network,
            rpc_url: address.and(rpc_url),
            key,
        });
        SourceCheck { reply_ms }
    });
    (result, events)
}

/// «Check» of a network as the core reads it now (its own address with its kept key, or the public one).
pub fn check_current_with(
    vault: &VaultHandle,
    ask: &dyn Fn(&Source) -> bool,
    keys: &SourceKeys,
    network: &str,
) -> Outcome<SourceCheck> {
    let (source, events) =
        vault.call(|v| Ok(open_database(v).and_then(|db| source_of(&db, keys, network))));
    let result = source
        .map_err(SourceError::from)
        .and_then(|s| s)
        .and_then(|source| ask_timed(ask, &source))
        .map(|reply_ms| SourceCheck { reply_ms });
    (result, events)
}

fn audit(database: &Database, action: &str, network: &str, key: bool) -> Result<(), SourceError> {
    let key = if key { "yes" } else { "no" };
    ActivityLog::new(database.clone())
        .append("settings", action, &format!("network={network}; key={key}"))
        .map(|_| ())
        .map_err(from_db)
}

fn stored(database: &Database, network: &str) -> Result<Option<OwnSource>, SourceError> {
    Ok(ChainSources::new(database.clone())
        .list()
        .map_err(from_db)?
        .into_iter()
        .find(|s| s.chain_key == network))
}

/// Stores the checked source: «Default» drops the network's own rows and their keys; an own address replaces them,
/// with the new key, the kept one or none — rows, vault records and the audit in one transaction.
pub fn save_with(
    vault: &mut AppVault,
    slot: &CheckedSource,
    keys: &SourceKeys,
) -> Result<(), SourceError> {
    let database = open_database(vault)?;
    let held = slot.slot();
    let checked = held.as_ref().ok_or(SourceError::NothingChecked)?;
    let sources = ChainSources::new(database.clone());
    let batch = database.begin_batch().map_err(from_db)?;
    let (action, key) = match &checked.rpc_url {
        None => {
            for record in sources.clear(&checked.network).map_err(from_db)? {
                vault.delete_secret(record)?;
            }
            ("source_reset", None)
        }
        Some(url) => {
            let kept = stored(&database, &checked.network)?.and_then(|s| s.secret_id);
            let record = match &checked.key {
                KeyChange::New(text) => Some(vault.put(
                    SecretKind::ServiceApiKey,
                    SecretBytes::new(text.as_bytes().to_vec()),
                )?),
                KeyChange::Keep => kept,
                KeyChange::Drop => None,
            };
            for old in sources
                .set(&checked.network, url, record)
                .map_err(from_db)?
            {
                if Some(old) != record {
                    vault.delete_secret(old)?;
                }
            }
            ("source_save", record)
        }
    };
    audit(&database, action, &checked.network, key.is_some())?;
    batch.commit().map_err(from_db)?;
    match (&checked.rpc_url, &checked.key) {
        (Some(_), KeyChange::New(text)) => keys.set(&checked.network, text.clone()),
        (Some(_), KeyChange::Keep) => {}
        _ => keys.remove(&checked.network),
    }
    drop(held);
    slot.clear();
    Ok(())
}

/// The key of a network's source after the password; every try is in the audit.
pub fn reveal_with(
    vault: &mut AppVault,
    network: &str,
    password: String,
) -> Result<RevealedKey, SourceError> {
    let database = open_database(vault)?;
    let record = stored(&database, network)?
        .and_then(|s| s.secret_id)
        .ok_or(SourceError::NoKey)?;
    match vault.reveal(record, &PasswordInput::new(password)) {
        Err(VaultError::WrongPassword) => {
            audit(&database, "reveal_denied", network, true)?;
            Err(SourceError::WrongPassword)
        }
        Err(other) => Err(SourceError::from(other)),
        Ok(shown) => {
            let value = std::str::from_utf8(shown.value.expose())
                .map_err(|_| SourceError::Storage)?
                .to_owned();
            audit(&database, "reveal_key", network, true)?;
            Ok(RevealedKey {
                id: record.0,
                value,
                hide_after_ms: shown.hide_after_ms,
            })
        }
    }
}

/// Puts the keys of every own source into memory (an unlock); a record that cannot be read is left out.
pub fn load_keys(vault: &mut AppVault, keys: &SourceKeys) -> Result<(), SourceError> {
    let database = open_database(vault)?;
    keys.clear();
    for source in ChainSources::new(database).list().map_err(from_db)? {
        if let Some(record) = source.secret_id
            && let Ok(key) = vault.account_token(record)
        {
            keys.set(&source.chain_key, key);
        }
    }
    Ok(())
}
