//! OKX: HMAC-SHA256, base64, of `ISO time + METHOD + path?query + body`; the passphrase travels in clear
//! (ADR 0028, "A+"): the vault gives it to the signer, the signer writes it into its header only.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use super::{
    AccountKeys, ExchangeVault, SignError, WireRequest, fill_header, header, path_and_query,
};
use crate::signer::exchange::{PLACEHOLDER_API_KEY, PLACEHOLDER_PASSPHRASE, PLACEHOLDER_SIGNATURE};

pub(super) fn sign(
    keys: &AccountKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    let preimage = format!(
        "{}{}{}{}",
        header(request, "OK-ACCESS-TIMESTAMP")?,
        request.method,
        path_and_query(&request.url)?,
        request.body.as_deref().unwrap_or(""),
    );
    let signature = STANDARD.encode(vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    let passphrase = vault
        .exchange_passphrase(keys.secret)?
        .ok_or(SignError::SigningFailed)?;
    let passphrase =
        String::from_utf8(passphrase.expose().to_vec()).map_err(|_| SignError::SigningFailed)?;
    fill_header(request, "OK-ACCESS-SIGN", PLACEHOLDER_SIGNATURE, signature)?;
    fill_header(
        request,
        "OK-ACCESS-KEY",
        PLACEHOLDER_API_KEY,
        keys.api_key.clone(),
    )?;
    fill_header(
        request,
        "OK-ACCESS-PASSPHRASE",
        PLACEHOLDER_PASSPHRASE,
        passphrase,
    )
}
