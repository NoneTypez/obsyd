//! Deposit addresses from a CSV file (E05, ADR 0063). The core reads the file the person chose (the window never
//! sees its path or its rows): `wallet, account, network, address, memo` (RFC 4180 fields, an optional header,
//! BOM and CRLF taken). A wallet is named by its address or by a label only it has, an account by its label or
//! UID, a network by its key or name; an empty address binds the wallet to wait for one. Every row is checked
//! before anything is written, in one transaction; a refused row is reported by its physical line and a reason.

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use specta::Type;

use super::ExchangeError;
use super::addresses::{checked_address, memo_of, network_fits};
use super::deposit_networks::named_networks;
use super::flow::from_db;
use super::manage::with_database;
use crate::commands::VaultHandle;
use crate::db::{
    AccountView, ActivityLog, AddressSource, Binding, Database, DepositAddresses,
    ExchangeAccountsView, NewAddress, Wallet, Wallets,
};
use crate::signer::exchange::ExchangeId;
use crate::vault::VaultEvent;

const HEADER: [&str; 5] = ["wallet", "account", "network", "address", "memo"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CsvReason {
    /// Columns, an unknown account or network, a network of another family, an address or memo of a wrong form.
    Format,
    /// The same wallet, account and network, or the same address, earlier in the file.
    Duplicate,
    /// No wallet, or more than one, by that address or label.
    UnknownWallet,
    /// The address is bound to another wallet.
    Shared,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct CsvRefusal {
    pub line: u32,
    pub reason: CsvReason,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct CsvReport {
    pub accepted: u32,
    pub refused: Vec<CsvRefusal>,
}

/// The fields of one line (RFC 4180 without line breaks inside quotes); `None` is a broken quote.
fn fields(line: &str) -> Option<Vec<String>> {
    let mut out = Vec::new();
    let mut field = String::new();
    let mut chars = line.chars().peekable();
    let mut quoted = false;
    while let Some(c) = chars.next() {
        match (quoted, c) {
            (true, '"') if chars.peek() == Some(&'"') => {
                chars.next();
                field.push('"');
            }
            (true, '"') => quoted = false,
            (false, '"') if field.trim().is_empty() => {
                field.clear();
                quoted = true;
            }
            (false, ',') => out.push(std::mem::take(&mut field)),
            (_, c) => field.push(c),
        }
    }
    if quoted {
        return None;
    }
    out.push(field);
    Some(out.into_iter().map(|f| f.trim().to_owned()).collect())
}

/// The one item found, if exactly one was.
fn one<T>(found: Vec<&T>) -> Option<&T> {
    (found.len() == 1).then(|| found[0])
}

/// What a file row names, before it is checked against the database.
struct Lookup {
    wallets: Vec<Wallet>,
    accounts: Vec<AccountView>,
    networks: Vec<(String, String, String)>,
}

impl Lookup {
    fn read(database: &Database, exchange: ExchangeId) -> Result<Self, ExchangeError> {
        Ok(Self {
            wallets: Wallets::new(database.clone()).list().map_err(from_db)?,
            accounts: ExchangeAccountsView::new(database.clone())
                .read(exchange.as_str())
                .map_err(from_db)?,
            networks: named_networks(),
        })
    }

    fn wallet(&self, text: &str) -> Option<&Wallet> {
        one(self.wallets.iter().filter(|w| w.address == text).collect())
            .or_else(|| {
                one(self
                    .wallets
                    .iter()
                    .filter(|w| w.address.eq_ignore_ascii_case(text))
                    .collect())
            })
            .or_else(|| {
                one(self
                    .wallets
                    .iter()
                    .filter(|w| !w.label.is_empty() && w.label == text)
                    .collect())
            })
    }

    fn account(&self, text: &str) -> Option<&AccountView> {
        let found: Vec<_> = self
            .accounts
            .iter()
            .filter(|a| a.label == text || a.external_id.as_deref() == Some(text))
            .collect();
        (found.len() == 1).then(|| found[0])
    }

    fn network(&self, text: &str) -> Option<&str> {
        self.networks
            .iter()
            .find(|(key, name, _)| key == text || name.eq_ignore_ascii_case(text))
            .map(|(key, _, _)| key.as_str())
    }
}

/// A row ready to write.
struct Row {
    binding: Binding,
    address: Option<NewAddress>,
}

fn row_of(lookup: &Lookup, cells: &[String]) -> Result<Row, CsvReason> {
    if !(4..=5).contains(&cells.len()) || cells[..3].iter().any(String::is_empty) {
        return Err(CsvReason::Format);
    }
    let wallet = lookup.wallet(&cells[0]).ok_or(CsvReason::UnknownWallet)?;
    let account = lookup.account(&cells[1]).ok_or(CsvReason::Format)?;
    let network = lookup.network(&cells[2]).ok_or(CsvReason::Format)?;
    let memo = memo_of(cells.get(4).map(String::as_str)).map_err(|_| CsvReason::Format)?;
    let address = if cells[3].is_empty() {
        if !network_fits(network, &wallet.chain_key) {
            return Err(CsvReason::Format);
        }
        None
    } else {
        let address = checked_address(network, &wallet.chain_key, &cells[3])
            .map_err(|_| CsvReason::Format)?;
        Some(NewAddress {
            address,
            memo,
            source: AddressSource::Csv,
        })
    };
    let binding = Binding {
        wallet_id: wallet.id.clone(),
        account_id: account.id.clone(),
        network: network.to_owned(),
    };
    Ok(Row { binding, address })
}

/// The rows of the file with their physical line; blank lines and a header row are skipped.
fn lines(text: &str) -> Vec<(u32, &str)> {
    let mut rows: Vec<(u32, &str)> = text
        .trim_start_matches('\u{feff}')
        .lines()
        .enumerate()
        .map(|(index, line)| (u32::try_from(index + 1).unwrap_or(u32::MAX), line))
        .filter(|(_, line)| !line.trim().is_empty())
        .collect();
    let header = rows
        .first()
        .and_then(|(_, line)| fields(line))
        .is_some_and(|cells| {
            cells.len() >= 4
                && cells
                    .iter()
                    .zip(HEADER)
                    .all(|(cell, name)| cell.eq_ignore_ascii_case(name))
        });
    if header {
        rows.remove(0);
    }
    rows
}

/// The rows an import of `text` reads.
pub fn row_count(text: &str) -> u32 {
    u32::try_from(lines(text).len()).unwrap_or(u32::MAX)
}

struct Written {
    seen_bindings: HashSet<(String, String, String)>,
    seen_addresses: HashSet<(String, String)>,
}

fn write_row(repo: &DepositAddresses, written: &mut Written, row: &Row) -> Result<(), CsvReason> {
    let b = &row.binding;
    let pair = (b.wallet_id.clone(), b.account_id.clone(), b.network.clone());
    let place = row
        .address
        .as_ref()
        .map(|a| (b.network.clone(), a.address.clone()));
    let repeated = place
        .as_ref()
        .is_some_and(|p| written.seen_addresses.contains(p));
    if written.seen_bindings.contains(&pair) || repeated {
        return Err(CsvReason::Duplicate);
    }
    match &row.address {
        None => {
            repo.bind(b).map_err(|_| CsvReason::Format)?;
        }
        Some(address) => {
            match repo.owner_of(&b.network, &address.address) {
                Ok(Some(owner)) if owner != b.wallet_id => return Err(CsvReason::Shared),
                Ok(_) => {}
                Err(_) => return Err(CsvReason::Format),
            }
            repo.set(b, address).map_err(|_| CsvReason::Shared)?;
        }
    }
    written.seen_bindings.insert(pair);
    written.seen_addresses.extend(place);
    Ok(())
}

fn import_rows(
    database: &Database,
    exchange: ExchangeId,
    text: &str,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u32, u32),
) -> Result<CsvReport, ExchangeError> {
    let lookup = Lookup::read(database, exchange)?;
    let rows = lines(text);
    let total = u32::try_from(rows.len()).unwrap_or(u32::MAX);
    let step = total.div_ceil(100).max(1);
    let repo = DepositAddresses::new(database.clone());
    let batch = database.begin_batch().map_err(from_db)?;
    let mut written = Written {
        seen_bindings: HashSet::new(),
        seen_addresses: HashSet::new(),
    };
    let mut report = CsvReport {
        accepted: 0,
        refused: Vec::new(),
    };
    for (done, (line, text)) in (1..).zip(rows) {
        if cancel.load(Ordering::SeqCst) {
            return Err(ExchangeError::Cancelled);
        }
        let outcome = fields(text)
            .ok_or(CsvReason::Format)
            .and_then(|cells| row_of(&lookup, &cells))
            .and_then(|row| write_row(&repo, &mut written, &row));
        match outcome {
            Ok(()) => report.accepted += 1,
            Err(reason) => report.refused.push(CsvRefusal { line, reason }),
        }
        if done % step == 0 || done == total {
            progress(done, total);
        }
    }
    let details = format!(
        "exchange={}; accepted={}; refused={}",
        exchange.as_str(),
        report.accepted,
        report.refused.len()
    );
    ActivityLog::new(database.clone())
        .append("exchanges", "address_import", &details)
        .map_err(from_db)?;
    batch.commit().map_err(from_db)?;
    Ok(report)
}

/// Imports the rows of `text` into the bindings of `exchange` under the vault lock; `progress(done, total)` about
/// every 1 % and at the end. «Cancel» stops before the next row and writes nothing.
pub fn import_csv_with(
    vault: &VaultHandle,
    exchange: &str,
    text: &str,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u32, u32),
) -> (Result<CsvReport, ExchangeError>, Vec<VaultEvent>) {
    let Some(exchange) = ExchangeId::parse(exchange) else {
        return (Err(ExchangeError::Invalid), Vec::new());
    };
    with_database(vault, |_, database| {
        import_rows(database, exchange, text, cancel, progress)
    })
}
