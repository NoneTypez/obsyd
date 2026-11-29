//! The one signing scheme of adapters: the core puts the adapter's parameters, then the time and the key where
//! the manifest places them, signs the parts the manifest names with the vault's HMAC and places the signature.

use std::collections::BTreeMap;

use base64::Engine;

use super::{AdapterRead, AdapterSpec, Algorithm, Encoding, Part, Placement};
use crate::signer::exchange::schemes::hex;
use crate::signer::exchange::{ExchangeVault, SignError, SignedRequest};
use crate::vault::SecretId;

const MAX_PAIRS: usize = 32;
const MAX_VALUE: usize = 1024;

/// RFC 3986: only the unreserved characters stay as they are.
fn encode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn printable(text: &str) -> bool {
    !text.chars().any(char::is_control)
}

/// The adapter's own parameters: printable, names of the query alphabet, none of the scheme's names.
fn checked_pairs(spec: &AdapterSpec, read: &AdapterRead) -> Result<(), SignError> {
    let signing = &spec.signing;
    let own: Vec<&str> = [&signing.timestamp, &signing.api_key, &signing.signature]
        .into_iter()
        .filter_map(|place| match place {
            Placement::Query(name) => Some(name.as_str()),
            Placement::Header(_) => None,
        })
        .collect();
    let name_ok = |name: &str| {
        !name.is_empty()
            && name.len() <= 64
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
            && !own.contains(&name)
    };
    let fine = read.query.len() <= MAX_PAIRS
        && read
            .query
            .iter()
            .all(|(name, value)| name_ok(name) && value.len() <= MAX_VALUE && printable(value));
    fine.then_some(()).ok_or(SignError::MalformedRequest)
}

fn mac(
    spec: &AdapterSpec,
    vault: &mut impl ExchangeVault,
    secret: SecretId,
    prehash: &str,
) -> Result<String, SignError> {
    let bytes = match spec.signing.algorithm {
        Algorithm::Sha256 => vault.exchange_mac(secret, prehash.as_bytes())?.to_vec(),
        Algorithm::Sha512 => vault
            .exchange_mac_sha512(secret, prehash.as_bytes())?
            .to_vec(),
    };
    Ok(match spec.signing.encoding {
        Encoding::Hex => hex(&bytes),
        Encoding::Base64 => base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

fn put(
    place: &Placement,
    value: String,
    pairs: &mut Vec<(String, String)>,
    headers: &mut BTreeMap<String, String>,
) {
    match place {
        Placement::Query(name) => pairs.push((name.clone(), value)),
        Placement::Header(name) => {
            headers.insert(name.clone(), value);
        }
    }
}

fn query_text(pairs: &[(String, String)]) -> String {
    pairs
        .iter()
        .map(|(name, value)| format!("{}={}", encode(name), encode(value)))
        .collect::<Vec<_>>()
        .join("&")
}

/// Signs a read of the adapter's list for the account whose vault record is `secret`, at the core's `now_ms`.
pub fn sign_adapter(
    spec: &AdapterSpec,
    vault: &mut impl ExchangeVault,
    secret: SecretId,
    read: &AdapterRead,
    now_ms: u64,
) -> Result<SignedRequest, SignError> {
    if read.method != "GET" || !spec.reads.contains(&read.path) {
        return Err(SignError::OperationNotAllowed);
    }
    checked_pairs(spec, read)?;
    let signing = &spec.signing;
    let time = if signing.seconds {
        now_ms / 1000
    } else {
        now_ms
    }
    .to_string();
    let api_key = vault.exchange_api_key(secret)?;
    let mut pairs = read.query.clone();
    let mut headers = BTreeMap::new();
    put(&signing.timestamp, time.clone(), &mut pairs, &mut headers);
    put(&signing.api_key, api_key.clone(), &mut pairs, &mut headers);
    let query = query_text(&pairs);
    let prehash = signing
        .prehash
        .iter()
        .map(|part| match part {
            Part::Timestamp => time.as_str(),
            Part::Method => "GET",
            Part::Path => read.path.as_str(),
            Part::Query => query.as_str(),
            Part::ApiKey => api_key.as_str(),
        })
        .collect::<Vec<_>>()
        .join(&signing.separator);
    let signature = mac(spec, vault, secret, &prehash)?;
    put(&signing.signature, signature, &mut pairs, &mut headers);
    let full = query_text(&pairs);
    let url = if full.is_empty() {
        format!("https://{}{}", spec.host, read.path)
    } else {
        format!("https://{}{}?{full}", spec.host, read.path)
    };
    Ok(SignedRequest {
        url,
        headers,
        body: None,
    })
}
