//! KuCoin, key version 2: HMAC-SHA256, base64, of `timestamp + METHOD + path?query + body`; the passphrase is
//! sent as its own HMAC with the secret, which the vault computes, so the passphrase never leaves the vault.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use super::{
    ExchangeVault, SignError, SigningKeys, WireRequest, fill_header, header, path_and_query,
};
use crate::signer::exchange::{PLACEHOLDER_API_KEY, PLACEHOLDER_SIGNATURE};

pub(super) fn sign(
    keys: &SigningKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    // Version 1 would send the passphrase in clear: the core signs version 2 only.
    if header(request, "KC-API-KEY-VERSION")? != "2" {
        return Err(SignError::MalformedRequest);
    }
    let preimage = format!(
        "{}{}{}{}",
        header(request, "KC-API-TIMESTAMP")?,
        request.method,
        path_and_query(&request.url)?,
        request.body.as_deref().unwrap_or(""),
    );
    let signature = STANDARD.encode(vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    let passphrase = vault
        .exchange_passphrase_mac(keys.secret)?
        .ok_or(SignError::SigningFailed)?;
    fill_header(request, "KC-API-SIGN", PLACEHOLDER_SIGNATURE, signature)?;
    fill_header(
        request,
        "KC-API-PASSPHRASE",
        PLACEHOLDER_SIGNATURE,
        STANDARD.encode(passphrase),
    )?;
    fill_header(
        request,
        "KC-API-KEY",
        PLACEHOLDER_API_KEY,
        keys.api_key.clone(),
    )
}
