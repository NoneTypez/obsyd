//! The flows behind the exchange commands (E01, ADR 0059). Connecting writes the vault record, the account row
//! and the audit line in one transaction. A check or a balance holds the vault lock only to find the account; the
//! sidecar is asked outside it, so its `sign_exchange_request` reaches the vault meanwhile.

use zeroize::Zeroizing;

use super::node::ExchangeNode;
use super::{ConnectExchange, ExchangeError, KeyPermissions, SpotBalance};
use crate::commands::VaultHandle;
use crate::db::{ActivityLog, Database, DbError, ExchangeKind, Exchanges, NewExchangeAccount};
use crate::signer::exchange::ExchangeId;
use crate::vault::{SecretBytes, VaultError, VaultEvent, VaultState};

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

fn needs_passphrase(exchange: ExchangeId) -> bool {
    matches!(exchange, ExchangeId::Okx | ExchangeId::Kucoin)
}

/// The checked parts of a connection: the exchange, the trimmed label, key and secret, the passphrase.
struct Checked {
    exchange: ExchangeId,
    label: String,
    api_key: String,
    secret: SecretBytes,
    passphrase: Option<SecretBytes>,
}

fn check(request: &ConnectExchange) -> Result<Checked, ExchangeError> {
    let exchange = ExchangeId::parse(&request.exchange).ok_or(ExchangeError::Invalid)?;
    let (label, api_key) = (request.label.trim(), request.api_key.trim());
    let secret = Zeroizing::new(request.secret.trim().to_owned());
    let passphrase = request
        .passphrase
        .as_ref()
        .map(|p| Zeroizing::new(p.to_string()));
    let passphrase_fits = match &passphrase {
        Some(passphrase) => needs_passphrase(exchange) && !passphrase.is_empty(),
        None => !needs_passphrase(exchange),
    };
    if label.is_empty() || api_key.is_empty() || secret.is_empty() || !passphrase_fits {
        return Err(ExchangeError::Invalid);
    }
    Ok(Checked {
        exchange,
        label: label.to_owned(),
        api_key: api_key.to_owned(),
        secret: SecretBytes::new(secret.as_bytes().to_vec()),
        passphrase: passphrase.map(|p| SecretBytes::new(p.as_bytes().to_vec())),
    })
}

/// Connects a main account: one vault record (API key, secret, passphrase), one row, one audit line.
pub fn connect_with(
    vault: &VaultHandle,
    request: ConnectExchange,
) -> (Result<String, ExchangeError>, Events) {
    let checked = match check(&request) {
        Ok(checked) => checked,
        Err(error) => return (Err(error), Vec::new()),
    };
    drop(request);
    let (result, events) = vault.call(|v| {
        if v.status()? != VaultState::Unlocked {
            return Err(VaultError::Locked);
        }
        let database = v.store_mut().database();
        Ok(store(v, &database, checked))
    });
    (result.map_err(from_vault).and_then(|stored| stored), events)
}

fn store(
    vault: &mut crate::commands::AppVault,
    database: &Database,
    checked: Checked,
) -> Result<String, ExchangeError> {
    refuse_a_repeated_key(vault, database, &checked)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let secret = vault
        .put_exchange_credentials(&checked.api_key, checked.secret, checked.passphrase)
        .map_err(from_vault)?;
    let id = Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: checked.exchange.as_str().to_owned(),
            kind: ExchangeKind::Main,
            parent_id: None,
            label: checked.label,
            external_id: None,
            secret_id: Some(secret),
            permissions: String::new(),
        })
        .map_err(from_db)?;
    let details = format!("exchange={}", checked.exchange.as_str());
    ActivityLog::new(database.clone())
        .append("exchanges", "connect", &details)
        .map_err(from_db)?;
    batch.commit().map_err(from_db)?;
    Ok(id)
}

/// One API key is connected once on an exchange (Q73): the vault compares it with the record of every account of
/// that exchange, so no stored key leaves the vault for this.
fn refuse_a_repeated_key(
    vault: &mut crate::commands::AppVault,
    database: &Database,
    checked: &Checked,
) -> Result<(), ExchangeError> {
    let accounts = Exchanges::new(database.clone())
        .accounts_of(checked.exchange.as_str())
        .map_err(from_db)?;
    for secret in accounts.into_iter().filter_map(|account| account.secret_id) {
        if vault
            .exchange_api_key_matches(secret, &checked.api_key)
            .map_err(from_vault)?
        {
            return Err(ExchangeError::Duplicate);
        }
    }
    Ok(())
}

/// The database of an unlocked vault and the exchange of a stored account.
fn account(
    vault: &VaultHandle,
    id: &str,
    events: &mut Events,
) -> Result<(Database, ExchangeId), ExchangeError> {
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
    let exchange = ExchangeId::parse(&exchange).ok_or(ExchangeError::UnknownAccount)?;
    Ok((database, exchange))
}

/// Checks the key of a stored account; the audit log gets the exchange and the kind of the result.
pub fn check_key_with(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    id: &str,
) -> (Result<KeyPermissions, ExchangeError>, Events) {
    let mut events = Vec::new();
    let result = account(vault, id, &mut events).and_then(|(database, exchange)| {
        let checked = node.check_key(exchange, id);
        let word = checked.as_ref().map_or_else(|error| error.word(), |_| "ok");
        let details = format!("exchange={}; result={word}", exchange.as_str());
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
        account(vault, id, &mut events).and_then(|(_, exchange)| node.balances(exchange, id));
    (result, events)
}
