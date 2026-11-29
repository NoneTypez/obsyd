//! The signing of an own exchange adapter (E09, ADR 0091). An adapter is a plugin the core does not know: its
//! manifest describes how its exchange signs a request, and the core signs by that description alone, so a new
//! exchange needs no change of the core. Only the GET reads the manifest lists are signed, only for its one host,
//! with the core's time; the adapter chooses the path and its own query parameters, never the key, the time or
//! the signature. The rules are those of the package check (`exchange-spec.ts`), read again here.

mod sign;

use serde::Deserialize;
use serde_json::Value;

pub use sign::sign_adapter;

/// Where a value goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Placement {
    Header(String),
    Query(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub enum Algorithm {
    #[serde(rename = "hmac-sha256")]
    Sha256,
    #[serde(rename = "hmac-sha512")]
    Sha512,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Encoding {
    Hex,
    Base64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Part {
    Timestamp,
    Method,
    Path,
    Query,
    ApiKey,
}

/// How the exchange of an adapter signs, as its manifest says.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdapterSigning {
    pub algorithm: Algorithm,
    pub encoding: Encoding,
    pub seconds: bool,
    pub timestamp: Placement,
    pub api_key: Placement,
    pub signature: Placement,
    pub prehash: Vec<Part>,
    pub separator: String,
}

/// An adapter's exchange: its one host, the paths of its GET reads and its signing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdapterSpec {
    pub host: String,
    pub name: String,
    pub reads: Vec<String>,
    pub signing: AdapterSigning,
}

/// A read the adapter asks for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdapterRead {
    pub method: String,
    pub path: String,
    pub query: Vec<(String, String)>,
}

/// The manifest is not an adapter's the core can sign for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SpecError;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawRead {
    method: String,
    path: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawTime {
    unit: String,
    #[serde(rename = "in")]
    place: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct RawSigning {
    algorithm: Algorithm,
    encoding: Encoding,
    timestamp: RawTime,
    api_key: String,
    signature: String,
    prehash: Vec<Part>,
    #[serde(default)]
    separator: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawExchange {
    name: String,
    reads: Vec<RawRead>,
    signing: RawSigning,
}

fn name_char(c: char, query: bool) -> bool {
    c.is_ascii_alphanumeric() || c == '-' || (query && (c == '_' || c == '.'))
}

fn placement(text: &str) -> Result<Placement, SpecError> {
    let (place, name) = text.split_once(':').ok_or(SpecError)?;
    let query = match place {
        "header" => false,
        "query" => true,
        _ => return Err(SpecError),
    };
    if name.is_empty() || name.len() > 64 || !name.chars().all(|c| name_char(c, query)) {
        return Err(SpecError);
    }
    Ok(if query {
        Placement::Query(name.to_owned())
    } else {
        Placement::Header(name.to_owned())
    })
}

fn path(read: RawRead) -> Result<String, SpecError> {
    let RawRead { method, path } = read;
    let allowed = |c: char| c.is_ascii_alphanumeric() || "-_.~/".contains(c);
    let fine = method == "GET"
        && path.starts_with('/')
        && path.len() <= 256
        && path.chars().all(allowed)
        && !path.split('/').any(|part| part == "." || part == "..");
    fine.then_some(path).ok_or(SpecError)
}

fn signing(raw: RawSigning) -> Result<AdapterSigning, SpecError> {
    let seconds = match raw.timestamp.unit.as_str() {
        "ms" => false,
        "s" => true,
        _ => return Err(SpecError),
    };
    let places = [
        placement(&raw.timestamp.place)?,
        placement(&raw.api_key)?,
        placement(&raw.signature)?,
    ];
    let apart = places[0] != places[1] && places[0] != places[2] && places[1] != places[2];
    let mut parts = raw.prehash.clone();
    parts.sort_by_key(|part| *part as u8);
    parts.dedup();
    let separator = &raw.separator;
    let fine = apart
        && (1..=5).contains(&raw.prehash.len())
        && parts.len() == raw.prehash.len()
        && separator.len() <= 8
        && separator.chars().all(|c| (' '..='~').contains(&c));
    if !fine {
        return Err(SpecError);
    }
    let [timestamp, api_key, signature] = places;
    Ok(AdapterSigning {
        algorithm: raw.algorithm,
        encoding: raw.encoding,
        seconds,
        timestamp,
        api_key,
        signature,
        prehash: raw.prehash,
        separator: raw.separator,
    })
}

impl AdapterSpec {
    /// The spec of an adapter's `manifest.json`, or `SpecError` for anything the package check would refuse.
    pub fn from_manifest(manifest: &Value) -> Result<Self, SpecError> {
        if manifest["kind"] != "adapter" {
            return Err(SpecError);
        }
        let hosts = manifest["hosts"].as_array().ok_or(SpecError)?;
        let [host] = hosts.as_slice() else {
            return Err(SpecError);
        };
        let host = host.as_str().ok_or(SpecError)?;
        let host_char = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || "-.".contains(c);
        if host.starts_with("*.") || !host.contains('.') || !host.chars().all(host_char) {
            return Err(SpecError);
        }
        let raw: RawExchange =
            serde_json::from_value(manifest["exchange"].clone()).map_err(|_| SpecError)?;
        let name_fits =
            (1..=32).contains(&raw.name.chars().count()) && !raw.name.chars().any(char::is_control);
        if !name_fits || raw.reads.is_empty() || raw.reads.len() > 16 {
            return Err(SpecError);
        }
        let reads = raw
            .reads
            .into_iter()
            .map(path)
            .collect::<Result<Vec<_>, _>>()?;
        let mut unique = reads.clone();
        unique.sort();
        unique.dedup();
        if unique.len() != reads.len() {
            return Err(SpecError);
        }
        Ok(Self {
            host: host.to_owned(),
            name: raw.name,
            reads,
            signing: signing(raw.signing)?,
        })
    }
}

#[cfg(test)]
mod tests;
