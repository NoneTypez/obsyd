//! MEXC spot v3: HMAC-SHA256, hex, of the URL query (every method sends its parameters in the URL); the
//! signature is its last parameter, the API key a header.

use super::text::hex;
use super::{
    ExchangeVault, SignError, SigningKeys, WireRequest, fill_header, query,
    replace_signature_suffix, strip_signature_suffix,
};
use crate::signer::exchange::PLACEHOLDER_API_KEY;

pub(super) fn sign(
    keys: &SigningKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    let preimage = strip_signature_suffix(query(&request.url))?;
    let signature = hex(&vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    replace_signature_suffix(&mut request.url, &signature);
    fill_header(
        request,
        "X-MEXC-APIKEY",
        PLACEHOLDER_API_KEY,
        keys.api_key.clone(),
    )
}
