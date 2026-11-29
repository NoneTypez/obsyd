//! Sub-accounts and new keys (E03, ADR 0061). A sub-account is stored under the main account of its exchange with
//! its UID, then checked like a main one (Q73): a refusal removes it with its record. «Change keys» puts the new keys
//! into a record of their own and points the account at it while the exchange is asked, because the signer finds
//! keys by account; an accepted key drops the old record, a refused one points the account back and drops the new.

use super::flow::{
    NewKeys, NewRow, from_db, from_vault, keys_of, put_keys, refuse_a_repeated_key, store_account,
    venue_keys,
};
use super::manage::{ConnectedExchange, rights_text, settle, with_database};
use super::node::ExchangeNode;
use super::venue::Venue;
use super::{ExchangeError, KeyPermissions, check_key_with};
use crate::commands::{AppVault, VaultHandle};
use crate::db::{ActivityLog, Database, ExchangeKind, Exchanges};
use crate::signer::exchange::ExchangeId;
use crate::vault::{SecretId, VaultEvent};

type Events = Vec<VaultEvent>;

/// What the person typed into «Add subaccount keys».
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewSubaccount {
    pub exchange: String,
    pub label: String,
    /// The UID of the sub-account on the exchange; unique within the exchange.
    pub uid: String,
    pub keys: NewKeys,
}

fn row_of(request: &NewSubaccount) -> Result<(NewRow, super::flow::CheckedKeys), ExchangeError> {
    let exchange = ExchangeId::parse(&request.exchange).ok_or(ExchangeError::Invalid)?;
    let keys = keys_of(exchange, &request.keys)?;
    let (label, uid) = (request.label.trim(), request.uid.trim());
    if label.is_empty() || uid.is_empty() {
        return Err(ExchangeError::Invalid);
    }
    let row = NewRow {
        exchange: super::venue::Venue::Builtin(exchange),
        kind: ExchangeKind::Sub,
        parent_id: None,
        label: label.to_owned(),
        external_id: Some(uid.to_owned()),
    };
    Ok((row, keys))
}

/// «Check key» of a sub-account: store it under the main account, check, keep it or remove it again.
pub fn add_subaccount_with(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    request: NewSubaccount,
) -> (Result<ConnectedExchange, ExchangeError>, Events) {
    let checked = row_of(&request);
    drop(request);
    let (mut row, keys) = match checked {
        Ok(checked) => checked,
        Err(error) => return (Err(error), Vec::new()),
    };
    let (stored, events) = with_database(vault, |v, database| {
        let exchanges = Exchanges::new(database.clone());
        let exchange = row.exchange.as_str();
        let main = exchanges.main_of(exchange).map_err(from_db)?;
        row.parent_id = Some(main.ok_or(ExchangeError::UnknownAccount)?);
        let uid = row.external_id.as_deref().unwrap_or_default();
        if exchanges.uid_taken(exchange, uid).map_err(from_db)? {
            return Err(ExchangeError::UidTaken);
        }
        store_account(v, database, row, keys, "add_sub")
    });
    settle(vault, node, stored, events)
}

/// The exchange and the record of a stored account, under the vault lock.
fn stored(database: &Database, id: &str) -> Result<(Venue, SecretId), ExchangeError> {
    let (exchange, secret) = Exchanges::new(database.clone())
        .signing_account(id)
        .map_err(from_db)?
        .ok_or(ExchangeError::UnknownAccount)?;
    let exchange = Venue::parse(&exchange).ok_or(ExchangeError::UnknownAccount)?;
    Ok((exchange, secret.ok_or(ExchangeError::UnknownAccount)?))
}

/// Points the account at `to` and deletes the record `drop`, in one transaction, with an audit line if any.
fn swap(
    vault: &mut AppVault,
    database: &Database,
    id: &str,
    (to, drop): (SecretId, Option<SecretId>),
    audit: Option<(&str, String)>,
) -> Result<(), ExchangeError> {
    let batch = database.begin_batch().map_err(from_db)?;
    Exchanges::new(database.clone())
        .set_secret(id, to)
        .map_err(from_db)?;
    if let Some(drop) = drop {
        vault.delete_secret(drop).map_err(from_vault)?;
    }
    if let Some((action, details)) = audit {
        ActivityLog::new(database.clone())
            .append("exchanges", action, &details)
            .map_err(from_db)?;
    }
    batch.commit().map_err(from_db)
}

/// «Change keys»: the new keys are checked on the account before the old record goes; the label and UID stay.
pub fn replace_keys_with(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    id: &str,
    keys: NewKeys,
) -> (Result<KeyPermissions, ExchangeError>, Events) {
    let (switched, mut events) = with_database(vault, |v, database| {
        let (exchange, old) = stored(database, id)?;
        let pass = keys.passphrase.as_ref().map(|p| p.as_str());
        let checked = venue_keys(&exchange, &keys.api_key, &keys.secret, pass)?;
        refuse_a_repeated_key(v, database, exchange.as_str(), &checked.api_key, Some(id))?;
        let new = put_keys(v, checked)?;
        swap(v, database, id, (new, None), None)?;
        Ok((exchange, old, new))
    });
    drop(keys);
    let (exchange, old, new) = match switched {
        Ok(switched) => switched,
        Err(error) => return (Err(error), events),
    };
    let (checked, more) = check_key_with(vault, node, id);
    events.extend(more);
    let (result, more) = with_database(vault, |v, database| match checked {
        Ok(rights) => {
            Exchanges::new(database.clone())
                .set_permissions(id, &rights_text(rights))
                .map_err(from_db)?;
            let audit = ("replace_keys", format!("exchange={}", exchange.as_str()));
            swap(v, database, id, (new, Some(old)), Some(audit))?;
            Ok(rights)
        }
        Err(refusal) => {
            swap(v, database, id, (old, Some(new)), None)?;
            Err(refusal)
        }
    });
    events.extend(more);
    (result, events)
}
