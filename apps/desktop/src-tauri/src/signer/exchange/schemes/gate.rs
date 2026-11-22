//! Gate API v4: HMAC-SHA512, hex, of `METHOD \n path \n raw query \n hex(SHA-512(body)) \n seconds`. The raw
//! query is the URL query before percent-encoding; the path is the whole path (`/api/v4/...`).

use super::text::{hex, percent_decode};
use super::{ExchangeVault, SignError, SigningKeys, WireRequest, fill_header, header, split_url};
use crate::signer::exchange::{PLACEHOLDER_API_KEY, PLACEHOLDER_SIGNATURE};
use crate::vault::digest::sha512;

pub(super) fn sign(
    keys: &SigningKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    let (_, _, path_and_query) = split_url(&request.url)?;
    let (path, query) = path_and_query
        .split_once('?')
        .unwrap_or((path_and_query, ""));
    let body = request.body.as_deref().unwrap_or("");
    let preimage = format!(
        "{}\n{path}\n{}\n{}\n{}",
        request.method,
        percent_decode(query)?,
        hex(&sha512(body.as_bytes())),
        header(request, "Timestamp")?,
    );
    let signature = hex(&vault.exchange_mac_sha512(keys.secret, preimage.as_bytes())?);
    fill_header(request, "SIGN", PLACEHOLDER_SIGNATURE, signature)?;
    fill_header(request, "KEY", PLACEHOLDER_API_KEY, keys.api_key.clone())
}
