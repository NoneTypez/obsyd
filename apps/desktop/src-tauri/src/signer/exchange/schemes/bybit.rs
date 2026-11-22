//! Bybit v5: HMAC-SHA256, hex, of `timestamp + api key + recv window + (query for GET, body otherwise)`.

use super::text::hex;
use super::{ExchangeVault, SignError, SigningKeys, WireRequest, fill_header, header, query};
use crate::signer::exchange::{PLACEHOLDER_API_KEY, PLACEHOLDER_SIGNATURE};

pub(super) fn sign(
    keys: &SigningKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    let payload = if request.method == "GET" {
        query(&request.url)
    } else {
        request.body.as_deref().unwrap_or("")
    };
    let preimage = format!(
        "{}{}{}{payload}",
        header(request, "X-BAPI-TIMESTAMP")?,
        keys.api_key,
        header(request, "X-BAPI-RECV-WINDOW")?,
    );
    let signature = hex(&vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    fill_header(request, "X-BAPI-SIGN", PLACEHOLDER_SIGNATURE, signature)?;
    fill_header(
        request,
        "X-BAPI-API-KEY",
        PLACEHOLDER_API_KEY,
        keys.api_key.clone(),
    )
}
