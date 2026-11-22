//! BingX: HMAC-SHA256, hex, of the URL query before percent-encoding; the signature is its last parameter, the
//! API key a header. Only the URL form: the JSON body form of sub-account transfers is not signed (E03+).

use super::text::{hex, percent_decode};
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
    if request.body.is_some() {
        return Err(SignError::MalformedRequest);
    }
    let preimage = percent_decode(strip_signature_suffix(query(&request.url))?)?;
    let signature = hex(&vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    replace_signature_suffix(&mut request.url, &signature);
    fill_header(
        request,
        "X-BX-APIKEY",
        PLACEHOLDER_API_KEY,
        keys.api_key.clone(),
    )
}
