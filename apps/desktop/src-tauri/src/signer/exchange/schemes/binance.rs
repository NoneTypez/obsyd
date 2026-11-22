//! Binance: HMAC-SHA256, hex, of the query string (in the URL for GET and DELETE, in the body otherwise); the
//! signature is its last parameter, the API key a header.

use super::text::hex;
use super::{
    ExchangeVault, SignError, SigningKeys, WireRequest, fill_header, query,
    replace_signature_suffix, sends_parameters_in_the_url, strip_signature_suffix,
};
use crate::signer::exchange::PLACEHOLDER_API_KEY;

pub(super) fn sign(
    keys: &SigningKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    let in_url = sends_parameters_in_the_url(&request.method);
    let text = if in_url {
        query(&request.url)
    } else {
        request.body.as_deref().unwrap_or("")
    };
    let preimage = strip_signature_suffix(text)?;
    let signature = hex(&vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    let target = if in_url {
        &mut request.url
    } else {
        request.body.as_mut().ok_or(SignError::MalformedRequest)?
    };
    replace_signature_suffix(target, &signature);
    fill_header(
        request,
        "X-MBX-APIKEY",
        PLACEHOLDER_API_KEY,
        keys.api_key.clone(),
    )
}
