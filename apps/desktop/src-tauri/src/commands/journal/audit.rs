//! The «Audit» tab (L01, ADR 0094): the sensitive actions of `activity_log` in the five kinds of the reference
//! (`lg.aud.act.*`). A record holds ids, words and counts only; the object is named here by what its ids stand for
//! today (a deleted wallet or account has no name). Other records (a profile made, a plugin installed…) stay in the
//! log and are not shown. No answer carries a key, a password or a secret.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::LogError;
use super::sources::source_of;
use crate::commands::{UsdAmount, exchange_name};
use crate::db::decimal::parse_decimal_text;
use crate::db::{AuditEntry, Database, Journal, Runs};
use crate::signer::exchange::ExchangeId;

/// Records a page reads: the window of the reference.
const PAGE: u32 = 400;

/// The records shown, as `category/action`.
pub const AUDIT_KINDS: [&str; 14] = [
    "wallets/reveal_key",
    "wallets/reveal_denied",
    "profiles/reveal_secret",
    "profiles/reveal_denied",
    "settings/reveal_key",
    "settings/reveal_denied",
    "export/ok",
    "export/denied",
    "exchanges/check",
    "runs/permit",
    "exchanges/order_permit",
    "exchanges/withdraw_permit",
    "vault/password",
    "vault/backup_export",
];

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AuditRequest {
    /// Records written before this place (the next page).
    pub before: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(serde::Deserialize))]
pub enum AuditAction {
    Reveal,
    Export,
    Permit,
    Connect,
    /// A change of the master password (S04, Q13): the vault is keyed anew.
    Rekey,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AuditResult {
    Ok,
    Denied,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AuditWhy {
    /// The master password did not confirm the action.
    Unconfirmed,
    /// The exchange refused the API key.
    KeyRefused,
}

/// A wallet by its profile, label, public address and network key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(serde::Deserialize))]
pub struct AuditWallet {
    pub profile: Option<String>,
    pub label: String,
    pub address: String,
    pub chain: String,
}

/// An account of a profile by the profile and the service (`profile_accounts.kind`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(serde::Deserialize))]
pub struct AuditAccount {
    pub profile: String,
    pub service: String,
}

/// The data source of a network by the network's name and the service of its own address (none: the public node
/// or an address of no known service).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(serde::Deserialize))]
pub struct AuditSource {
    pub network: String,
    pub service: Option<String>,
}

/// The run a permit allowed: a run of a project by its names, another by its kind; `unknown` for an old record.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[cfg_attr(test, derive(serde::Deserialize))]
pub enum PermitRun {
    Project {
        project: String,
        plugin: Option<String>,
    },
    Transfer,
    Batch,
    Order,
    Withdraw,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[cfg_attr(test, derive(serde::Deserialize))]
pub enum AuditObject {
    WalletKey {
        wallet: Option<AuditWallet>,
    },
    /// The account of a profile whose stored value was shown.
    Account {
        account: Option<AuditAccount>,
    },
    /// The API key of a network's data source (S02 «Show API key», S06).
    SourceKey {
        source: Option<AuditSource>,
    },
    /// An export of one data set (`ex2.ds.<set>`).
    Export {
        set: String,
    },
    /// An exchange by its name (an own exchange by its adapter's key) and the label of the account the key is
    /// for, while it exists.
    Exchange {
        exchange: String,
        account: Option<String>,
    },
    /// A backup file by its name without the extension (`vault/backup_export`, S05).
    Backup {
        name: String,
    },
    Permit {
        run: PermitRun,
        limit: Option<UsdAmount>,
    },
    Vault,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AuditRow {
    pub seq: u32,
    pub at: String,
    pub action: AuditAction,
    pub object: AuditObject,
    pub result: AuditResult,
    pub why: Option<AuditWhy>,
}

/// A page, newest first; `total` counts every shown record.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AuditPage {
    pub rows: Vec<AuditRow>,
    pub total: u32,
    pub oldest: Option<u32>,
    pub more: bool,
}

/// The value of `name` in `name=value; name=value`.
fn field<'a>(details: &'a str, name: &str) -> Option<&'a str> {
    details
        .split("; ")
        .filter_map(|part| part.split_once('='))
        .find_map(|(key, value)| (key == name).then_some(value))
}

fn place(seq: i64) -> u32 {
    u32::try_from(seq).unwrap_or(u32::MAX)
}

fn limit_of(details: &str) -> Option<UsdAmount> {
    let (raw, decimals) = parse_decimal_text(field(details, "limit")?)?;
    Some(UsdAmount { raw, decimals })
}

fn permit_run(runs: &Runs, entry: &AuditEntry) -> Result<PermitRun, LogError> {
    let details = entry.details.as_str();
    if let Some(run) = field(details, "run")
        && let Some(label) = runs.label(run)?
    {
        return Ok(PermitRun::Project {
            project: label.project,
            plugin: label.plugin,
        });
    }
    Ok(match (entry.action.as_str(), field(details, "kind")) {
        ("order_permit", _) | (_, Some("order")) => PermitRun::Order,
        ("withdraw_permit", _) | (_, Some("withdraw")) => PermitRun::Withdraw,
        (_, Some("batch")) => PermitRun::Batch,
        (_, Some("transfer")) => PermitRun::Transfer,
        _ => PermitRun::Unknown,
    })
}

fn wallet_of(journal: &Journal, details: &str) -> Result<AuditObject, LogError> {
    let wallet = match field(details, "wallet") {
        Some(id) => journal.wallet_name(id)?.map(|name| AuditWallet {
            profile: name.profile,
            label: name.label,
            address: name.address,
            chain: name.chain,
        }),
        None => None,
    };
    Ok(AuditObject::WalletKey { wallet })
}

fn account_of(journal: &Journal, details: &str) -> Result<AuditObject, LogError> {
    let account = match field(details, "account") {
        Some(id) => journal.account_name(id)?.map(|name| AuditAccount {
            profile: name.profile,
            service: name.kind,
        }),
        None => None,
    };
    Ok(AuditObject::Account { account })
}

fn exchange_of(journal: &Journal, details: &str) -> Result<AuditObject, LogError> {
    let account = match field(details, "account") {
        Some(id) => journal.exchange_label(id)?,
        None => None,
    };
    let id = field(details, "exchange").unwrap_or_default();
    let exchange = ExchangeId::parse(id).map_or_else(
        || id.strip_prefix("adapter:").unwrap_or(id).to_owned(),
        |known| exchange_name(known).to_owned(),
    );
    Ok(AuditObject::Exchange { exchange, account })
}

/// The result of a key check by its word: a refused key is said, other failures are not explained.
fn check_result(details: &str) -> (AuditResult, Option<AuditWhy>) {
    match field(details, "result") {
        Some("ok") => (AuditResult::Ok, None),
        Some("invalid_key") => (AuditResult::Failed, Some(AuditWhy::KeyRefused)),
        _ => (AuditResult::Failed, None),
    }
}

const DENIED: (AuditResult, Option<AuditWhy>) = (AuditResult::Denied, Some(AuditWhy::Unconfirmed));
const DONE: (AuditResult, Option<AuditWhy>) = (AuditResult::Ok, None);

type Read = (AuditAction, AuditObject, (AuditResult, Option<AuditWhy>));

/// The API key of a network's source shown, or refused for the password (S06).
fn source_reveal(database: &Database, entry: &AuditEntry) -> Result<Read, LogError> {
    let object = source_of(
        database,
        field(&entry.details, "network").unwrap_or_default(),
    )?;
    let outcome = if entry.action == "reveal_key" {
        DONE
    } else {
        DENIED
    };
    Ok((AuditAction::Reveal, object, outcome))
}

/// An export of a data set: refused for the password, or for another reason the record does not tell.
fn export_of(entry: &AuditEntry) -> Read {
    let set = field(&entry.details, "set").unwrap_or_default().to_owned();
    let outcome = match (entry.action.as_str(), field(&entry.details, "reason")) {
        ("ok", _) => DONE,
        (_, Some("password")) => DENIED,
        _ => (AuditResult::Denied, None),
    };
    (AuditAction::Export, AuditObject::Export { set }, outcome)
}

/// A record of the audit log as the tab shows it; `None` for a record of another kind.
pub(crate) fn row_of(
    (journal, runs, database): (&Journal, &Runs, &Database),
    entry: AuditEntry,
) -> Result<Option<AuditRow>, LogError> {
    let details = entry.details.as_str();
    let kind = format!("{}/{}", entry.category, entry.action);
    let (action, object, (result, why)) = match kind.as_str() {
        "wallets/reveal_key" => (AuditAction::Reveal, wallet_of(journal, details)?, DONE),
        "wallets/reveal_denied" => (AuditAction::Reveal, wallet_of(journal, details)?, DENIED),
        "profiles/reveal_secret" => (AuditAction::Reveal, account_of(journal, details)?, DONE),
        "profiles/reveal_denied" => (AuditAction::Reveal, account_of(journal, details)?, DENIED),
        "settings/reveal_key" | "settings/reveal_denied" => source_reveal(database, &entry)?,
        "export/ok" | "export/denied" => export_of(&entry),
        "exchanges/check" => (
            AuditAction::Connect,
            exchange_of(journal, details)?,
            check_result(details),
        ),
        "runs/permit" | "exchanges/order_permit" | "exchanges/withdraw_permit" => {
            let run = permit_run(runs, &entry)?;
            (
                AuditAction::Permit,
                AuditObject::Permit {
                    run,
                    limit: limit_of(details),
                },
                DONE,
            )
        }
        "vault/password" => (AuditAction::Rekey, AuditObject::Vault, DONE),
        "vault/backup_export" => (
            AuditAction::Export,
            AuditObject::Backup {
                name: field(details, "name").unwrap_or_default().to_owned(),
            },
            DONE,
        ),
        _ => return Ok(None),
    };
    Ok(Some(AuditRow {
        seq: place(entry.seq),
        at: entry.ts,
        action,
        object,
        result,
        why,
    }))
}

/// A page of the audit records, newest first.
pub fn audit_with(database: &Database, request: &AuditRequest) -> Result<AuditPage, LogError> {
    audit_page(database, request, PAGE)
}

pub(super) fn audit_page(
    database: &Database,
    request: &AuditRequest,
    size: u32,
) -> Result<AuditPage, LogError> {
    let journal = Journal::new(database.clone());
    let runs = Runs::new(database.clone());
    let entries = journal.audit(&AUDIT_KINDS, request.before.map(i64::from), size)?;
    let full = entries.len() == size as usize;
    let oldest = entries.last().map(|entry| place(entry.seq));
    let mut rows = Vec::with_capacity(entries.len());
    for entry in entries {
        rows.extend(row_of((&journal, &runs, database), entry)?);
    }
    Ok(AuditPage {
        rows,
        total: journal.audit_count(&AUDIT_KINDS)?,
        oldest,
        more: full,
    })
}
