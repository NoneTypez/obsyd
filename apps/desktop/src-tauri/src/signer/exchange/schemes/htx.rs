//! HTX (Huobi) signature version 2: HMAC-SHA256, base64, of `METHOD \n host \n path \n query`, where the query
//! holds the API key (`AccessKeyId`) and ends before `&Signature=`. The host is the one the request goes to.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use super::text::percent_encode;
use super::{ExchangeVault, SignError, SigningKeys, WireRequest, split_url};

const KEY_PART: &str = "AccessKeyId=OBSYD_API_KEY";
const SIGNATURE_SUFFIX: &str = "&Signature=OBSYD_SIGNATURE";

/// The query with the real API key, checked to hold the placeholder exactly once.
fn query_with_key(query: &str, api_key: &str) -> Result<String, SignError> {
    let parts: Vec<&str> = query.split('&').collect();
    if parts.iter().filter(|part| **part == KEY_PART).count() != 1 {
        return Err(SignError::MalformedRequest);
    }
    let key_part = format!("AccessKeyId={}", percent_encode(api_key));
    let replaced: Vec<&str> = parts
        .into_iter()
        .map(|part| {
            if part == KEY_PART {
                key_part.as_str()
            } else {
                part
            }
        })
        .collect();
    Ok(replaced.join("&"))
}

pub(super) fn sign(
    keys: &SigningKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    let (scheme, host, path_and_query) = split_url(&request.url)?;
    let (path, query) = path_and_query
        .split_once('?')
        .ok_or(SignError::MalformedRequest)?;
    let query = query
        .strip_suffix(SIGNATURE_SUFFIX)
        .ok_or(SignError::MalformedRequest)?;
    let auth = query_with_key(query, &keys.api_key)?;
    let preimage = format!("{}\n{host}\n{path}\n{auth}", request.method);
    let signature = STANDARD.encode(vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    request.url = format!(
        "{scheme}://{host}{path}?{auth}&Signature={}",
        percent_encode(&signature)
    );
    Ok(())
}
