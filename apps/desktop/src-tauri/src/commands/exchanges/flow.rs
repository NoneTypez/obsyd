//! The flows behind the exchange commands (E01, ADR 0059). Connecting writes the vault record, the account row
//! and the audit line in one transaction. A check or a balance holds the vault lock only to find the account; the
//! sidecar is asked outside it, so its `sign_exchange_request` reaches the vault meanwhile.

use zeroize::Zeroizing;

use super::node::ExchangeNode;
use super::venue::Venue;
use super::{ConnectExchange, ExchangeError, KeyPermissions, SpotBalance};
use crate::commands::{AppVault, VaultHandle};
use crate::db::{ActivityLog, Database, DbError, ExchangeKind, Exchanges, NewExchangeAccount};
use crate::signer::exchange::ExchangeId;
use crate::vault::{SecretBytes, SecretId, VaultError, VaultEvent, VaultState};

type Events = Vec<VaultEvent>;

pub(super) fn from_db(_: DbError) -> ExchangeError {
    ExchangeError::Refused
}

pub(super) fn from_vault(error: VaultError) -> ExchangeError {
    match error {
        VaultError::Locked => ExchangeError::Locked,
        _ => ExchangeError::Refused,
    }
}

/// The keys as the person typed them (E03): the API key, the secret and, for OKX and KuCoin, the passphrase.
#[derive(Clone, PartialEq, Eq)]
pub struct NewKeys {
    pub api_key: String,
    pub secret: Zeroizing<String>,
    pub passphrase: Option<Zeroizing<String>>,
}

impl std::fmt::Debug for NewKeys {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("NewKeys").finish_non_exhaustive()
    }
}

/// Checked keys: trimmed and non-empty, the passphrase exactly where the exchange has one.
pub(super) struct CheckedKeys {
    pub(super) api_key: String,
    secret: SecretBytes,
    passphrase: Option<SecretBytes>,
}

pub(super) fn checked_keys(
    exchange: ExchangeId,
    api_key: &str,
    secret: &str,
    passphrase: Option<&str>,
) -> Result<CheckedKeys, ExchangeError> {
    venue_keys(&Venue::Builtin(exchange), api_key, secret, passphrase)
}

pub(super) fn venue_keys(
    venue: &Venue,
    api_key: &str,
    secret: &str,
    passphrase: Option<&str>,
) -> Result<CheckedKeys, ExchangeError> {
    let api_key = api_key.trim();
    let secret = Zeroizing::new(secret.trim().to_owned());
    let fits = match passphrase {
        Some(passphrase) => venue.needs_passphrase() && !passphrase.is_empty(),
        None => !venue.needs_passphrase(),
    };
    if api_key.is_empty() || secret.is_empty() || !fits {
        return Err(ExchangeError::Invalid);
    }
    Ok(CheckedKeys {
        api_key: api_key.to_owned(),
        secret: SecretBytes::new(secret.as_bytes().to_vec()),
        passphrase: passphrase.map(|p| SecretBytes::new(p.as_bytes().to_vec())),
    })
}

pub(super) fn keys_of(exchange: ExchangeId, keys: &NewKeys) -> Result<CheckedKeys, ExchangeError> {
    checked_keys(
        exchange,
        &keys.api_key,
        &keys.secret,
        keys.passphrase.as_ref().map(|p| p.as_str()),
    )
}

/// The account row a connection writes: a main account, or a sub-account under its main one with its UID.
pub(super) struct NewRow {
    pub(super) exchange: Venue,
    pub(super) kind: ExchangeKind,
    pub(super) parent_id: Option<String>,
    pub(super) label: String,
    pub(super) external_id: Option<String>,
}

/// Connects a main account: one vault record (API key, secret, passphrase), one row, one audit line.
pub fn connect_with(
    vault: &VaultHandle,
    request: ConnectExchange,
) -> (Result<String, ExchangeError>, Events) {
    let checked = Venue::parse(&request.exchange)
        .ok_or(ExchangeError::Invalid)
        .and_then(|exchange| {
            let keys = venue_keys(
                &exchange,
                &request.api_key,
                &request.secret,
                request.passphrase.as_ref().map(|p| p.as_str()),
            )?;
            let label = request.label.trim();
            if label.is_empty() {
                return Err(ExchangeError::Invalid);
            }
            let row = NewRow {
                exchange,
                kind: ExchangeKind::Main,
                parent_id: None,
                label: label.to_owned(),
                external_id: None,
            };
            Ok((row, keys))
        });
    drop(request);
    let (row, keys) = match checked {
        Ok(checked) => checked,
        Err(error) => return (Err(error), Vec::new()),
    };
    let (result, events) = vault.call(|v| {
        if v.status()? != VaultState::Unlocked {
            return Err(VaultError::Locked);
        }
        let database = v.store_mut().database();
        Ok(store_account(v, &database, row, keys, "connect"))
    });
    (result.map_err(from_vault).and_then(|stored| stored), events)
}

/// Stores the record and the row and writes `action` to the audit log, in one transaction; a key already connected
/// on the exchange is refused first.
pub(super) fn store_account(
    vault: &mut AppVault,
    database: &Database,
    row: NewRow,
    keys: CheckedKeys,
    action: &str,
) -> Result<String, ExchangeError> {
    refuse_a_repeated_key(vault, database, row.exchange.as_str(), &keys.api_key, None)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let secret = vault
        .put_exchange_credentials(&keys.api_key, keys.secret, keys.passphrase)
        .map_err(from_vault)?;
    let id = Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: row.exchange.as_str().to_owned(),
            kind: row.kind,
            parent_id: row.parent_id,
            label: row.label,
            external_id: row.external_id,
            secret_id: Some(secret),
            permissions: String::new(),
        })
        .map_err(from_db)?;
    let details = format!("exchange={}", row.exchange.as_str());
    ActivityLog::new(database.clone())
        .append("exchanges", action, &details)
        .map_err(from_db)?;
    batch.commit().map_err(from_db)?;
    Ok(id)
}

/// Puts new keys into a record of their own, for «Change keys» (E03).
pub(super) fn put_keys(vault: &mut AppVault, keys: CheckedKeys) -> Result<SecretId, ExchangeError> {
    vault
        .put_exchange_credentials(&keys.api_key, keys.secret, keys.passphrase)
        .map_err(from_vault)
}

/// One API key is connected once on an exchange (Q73): the vault compares it with the record of every account of
/// that exchange (but `except`, the account whose keys change), so no stored key leaves the vault for this.
pub(super) fn refuse_a_repeated_key(
    vault: &mut AppVault,
    database: &Database,
    exchange: &str,
    api_key: &str,
    except: Option<&str>,
) -> Result<(), ExchangeError> {
    let accounts = Exchanges::new(database.clone())
        .accounts_of(exchange)
        .map_err(from_db)?;
    let others = accounts
        .into_iter()
        .filter(|account| Some(account.id.as_str()) != except);
    for secret in others.filter_map(|account| account.secret_id) {
        if vault
            .exchange_api_key_matches(secret, api_key)
            .map_err(from_vault)?
        {
            return Err(ExchangeError::Duplicate);
        }
    }
    Ok(())
}

/// The database of an unlocked vault and where a stored account trades.
fn account(
    vault: &VaultHandle,
    id: &str,
    events: &mut Events,
) -> Result<(Database, Venue), ExchangeError> {
    let (result, more) = vault.call(|v| match v.status()? {
        VaultState::Unlocked => Ok(v.store_mut().database()),
        _ => Err(VaultError::Locked),
    });
    events.extend(more);
    let database = result.map_err(from_vault)?;
    let (exchange, _) = Exchanges::new(database.clone())
        .signing_account(id)
        .map_err(from_db)?
        .ok_or(ExchangeError::UnknownAccount)?;
    let exchange = Venue::parse(&exchange).ok_or(ExchangeError::UnknownAccount)?;
    Ok((database, exchange))
}

/// The exchange of a stored account the core signs for itself.
fn builtin(
    vault: &VaultHandle,
    id: &str,
    events: &mut Events,
) -> Result<(Database, ExchangeId), ExchangeError> {
    match account(vault, id, events)? {
        (database, Venue::Builtin(exchange)) => Ok((database, exchange)),
        (_, Venue::Adapter(_)) => Err(ExchangeError::Refused),
    }
}

/// Checks the key of a stored account; the audit log gets the exchange and the kind of the result.
pub fn check_key_with(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    id: &str,
) -> (Result<KeyPermissions, ExchangeError>, Events) {
    let mut events = Vec::new();
    let result = account(vault, id, &mut events).and_then(|(database, exchange)| {
        let checked = match (&exchange, node.adapters()) {
            (Venue::Builtin(builtin), _) => node.check_key(*builtin, id),
            (Venue::Adapter(_), Some(side)) => {
                let key = exchange.adapter_key().unwrap_or_default();
                let (checked, more) = super::adapter::check_adapter_key_with(vault, side, key, id);
                events.extend(more);
                checked
            }
            (Venue::Adapter(_), None) => Err(ExchangeError::Refused),
        };
        let word = checked.as_ref().map_or_else(|error| error.word(), |_| "ok");
        let details = format!(
            "exchange={}; account={id}; result={word}",
            exchange.as_str()
        );
        ActivityLog::new(database)
            .append("exchanges", "check", &details)
            .map_err(from_db)?;
        checked
    });
    (result, events)
}

/// The spot balance of a stored account.
pub fn spot_balances_with(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    id: &str,
) -> (Result<Vec<SpotBalance>, ExchangeError>, Events) {
    let mut events = Vec::new();
    let result =
        builtin(vault, id, &mut events).and_then(|(_, exchange)| node.balances(exchange, id));
    (result, events)
}
