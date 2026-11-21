//! From the explorer's items to history rows (N02, ADR 0038). The core decides direction, status, fee, time and
//! asset; a malformed item refuses the page (`Network`), an item the wallet is not part of is skipped.

use super::tokens::Token;
use super::{RawTransaction, RawTransfer};
use crate::commands::NodeError;
use crate::db::{Fee, NewTransaction, TxDirection, TxStatus};
use crate::signer::evm::EvmAddress;

/// The wallet whose history is read, and where.
pub struct Wallet<'a> {
    pub id: &'a str,
    pub address: EvmAddress,
    pub network_key: &'a str,
    pub native_symbol: &'a str,
    pub tokens: &'a [Token],
    /// The fetch time: the time of a pending transaction.
    pub now: &'a str,
}

/// Every EVM chain counts its coin and its fees in 18 decimals.
const NATIVE_DECIMALS: u32 = 18;
/// The most digits of a 256-bit number.
const MAX_DIGITS: usize = 78;

fn digits(text: &str) -> Result<String, NodeError> {
    let fits =
        !text.is_empty() && text.len() <= MAX_DIGITS && text.bytes().all(|b| b.is_ascii_digit());
    fits.then(|| text.to_owned()).ok_or(NodeError::Network)
}

/// `0x` and 64 hex digits, stored in lower case.
fn tx_hash(text: &str) -> Result<String, NodeError> {
    let body = text.strip_prefix("0x").ok_or(NodeError::Network)?;
    let fits = body.len() == 64 && body.bytes().all(|b| b.is_ascii_hexdigit());
    fits.then(|| format!("0x{}", body.to_ascii_lowercase()))
        .ok_or(NodeError::Network)
}

/// `YYYY-MM-DDTHH:MM:SS[.fraction]Z` to the second; no time (a pending one) is the fetch time.
fn time(text: Option<&str>, now: &str) -> Result<String, NodeError> {
    let Some(text) = text else {
        return Ok(now.to_owned());
    };
    let shape = "dddd-dd-ddTdd:dd:dd";
    let (head, rest) = text
        .split_at_checked(shape.len())
        .ok_or(NodeError::Network)?;
    let head_fits = head
        .bytes()
        .zip(shape.bytes())
        .all(|(got, want)| match want {
            b'd' => got.is_ascii_digit(),
            _ => got == want,
        });
    let fraction = rest.strip_suffix('Z').ok_or(NodeError::Network)?;
    let fraction_fits = fraction.is_empty()
        || fraction
            .strip_prefix('.')
            .is_some_and(|f| !f.is_empty() && f.bytes().all(|b| b.is_ascii_digit()));
    (head_fits && fraction_fits)
        .then(|| format!("{head}Z"))
        .ok_or(NodeError::Network)
}

fn party(text: &str) -> Result<EvmAddress, NodeError> {
    EvmAddress::parse(text).map_err(|_| NodeError::Network)
}

/// The side of the wallet, or `None` when it is not part of the item.
fn direction(
    wallet: &EvmAddress,
    from: &str,
    to: Option<&str>,
) -> Result<Option<TxDirection>, NodeError> {
    let sends = party(from)? == *wallet;
    let gets = to.map(party).transpose()?.is_some_and(|to| to == *wallet);
    Ok(match (sends, gets) {
        (true, true) => Some(TxDirection::SelfTransfer),
        (true, false) => Some(TxDirection::Out),
        (false, true) => Some(TxDirection::In),
        (false, false) => None,
    })
}

fn status(text: Option<&str>) -> TxStatus {
    match text {
        Some("ok") => TxStatus::Confirmed,
        Some("error") => TxStatus::Failed,
        _ => TxStatus::Pending,
    }
}

fn transaction(
    wallet: &Wallet<'_>,
    item: &RawTransaction,
) -> Result<Option<NewTransaction>, NodeError> {
    let Some(direction) = direction(&wallet.address, &item.from, item.to.as_deref())? else {
        return Ok(None);
    };
    let fee = match (direction, &item.fee) {
        (TxDirection::In, _) | (_, None) => None,
        (_, Some(fee)) => Some(Fee {
            raw: digits(fee)?,
            decimals: NATIVE_DECIMALS,
        }),
    };
    Ok(Some(NewTransaction {
        wallet_id: wallet.id.to_owned(),
        chain_key: wallet.network_key.to_owned(),
        hash: tx_hash(&item.hash)?,
        direction,
        asset: wallet.native_symbol.to_owned(),
        amount_raw: digits(&item.value)?,
        decimals: NATIVE_DECIMALS,
        fee,
        status: status(item.status.as_deref()),
        ts: time(item.timestamp.as_deref(), wallet.now)?,
    }))
}

pub fn transactions(
    wallet: &Wallet<'_>,
    items: &[RawTransaction],
) -> Result<Vec<NewTransaction>, NodeError> {
    let rows = items.iter().map(|item| transaction(wallet, item));
    rows.filter_map(Result::transpose).collect()
}

/// A listed token is its symbol with the list's decimals; another is its contract in EIP-55 with the explorer's
/// decimals, and without readable decimals it is skipped.
fn asset(wallet: &Wallet<'_>, item: &RawTransfer) -> Result<Option<(String, u32)>, NodeError> {
    let contract = party(&item.token)?.to_string();
    if let Some(token) = wallet.tokens.iter().find(|t| t.address == contract) {
        return Ok(Some((token.symbol.clone(), token.decimals)));
    }
    let decimals = item
        .decimals
        .as_deref()
        .and_then(|d| d.parse::<u32>().ok())
        .filter(|d| *d <= 255);
    Ok(decimals.map(|d| (contract, d)))
}

fn transfer(wallet: &Wallet<'_>, item: &RawTransfer) -> Result<Option<NewTransaction>, NodeError> {
    let Some(direction) = direction(&wallet.address, &item.from, Some(&item.to))? else {
        return Ok(None);
    };
    let Some((asset, decimals)) = asset(wallet, item)? else {
        return Ok(None);
    };
    Ok(Some(NewTransaction {
        wallet_id: wallet.id.to_owned(),
        chain_key: wallet.network_key.to_owned(),
        hash: tx_hash(&item.hash)?,
        direction,
        asset,
        amount_raw: digits(&item.value)?,
        decimals,
        fee: None,
        status: TxStatus::Confirmed,
        ts: time(item.timestamp.as_deref(), wallet.now)?,
    }))
}

/// Two decimal digit strings added exactly.
fn add(a: &str, b: &str) -> String {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let mut sum = Vec::with_capacity(a.len().max(b.len()) + 1);
    let mut carry = 0;
    for at in 0..a.len().max(b.len()) {
        let digit = |s: &[u8]| s.len().checked_sub(at + 1).map_or(0, |i| s[i] - b'0');
        let total = digit(a) + digit(b) + carry;
        sum.push(b'0' + total % 10);
        carry = total / 10;
    }
    if carry > 0 {
        sum.push(b'0' + carry);
    }
    sum.iter().rev().map(|&d| char::from(d)).collect()
}

/// Transfers of one token in one direction within one transaction become one row with their sum.
pub fn transfers(
    wallet: &Wallet<'_>,
    items: &[RawTransfer],
) -> Result<Vec<NewTransaction>, NodeError> {
    let mut rows: Vec<NewTransaction> = Vec::new();
    for item in items {
        let Some(row) = transfer(wallet, item)? else {
            continue;
        };
        let same = |r: &&mut NewTransaction| {
            r.hash == row.hash && r.asset == row.asset && r.direction == row.direction
        };
        match rows.iter_mut().find(same) {
            Some(existing) => existing.amount_raw = add(&existing.amount_raw, &row.amount_raw),
            None => rows.push(row),
        }
    }
    Ok(rows)
}
