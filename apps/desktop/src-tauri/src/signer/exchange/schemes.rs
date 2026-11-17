//! The signing schemes of the spike (ADR 0028). Each builds the string to sign from the request itself, asks the
//! vault for the HMAC and writes the credentials into exactly the fields where the exchange expects them.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use super::{
    AccountKeys, ExchangeId, ExchangeVault, PLACEHOLDER_API_KEY, PLACEHOLDER_PASSPHRASE,
    PLACEHOLDER_SIGNATURE, SignError, SignedRequest, WireRequest,
};

pub(super) fn sign(
    exchange: ExchangeId,
    keys: &AccountKeys,
    vault: &mut impl ExchangeVault,
    request: WireRequest,
) -> Result<SignedRequest, SignError> {
    let mut request = request;
    match exchange {
        ExchangeId::Binance => binance(keys, vault, &mut request)?,
        ExchangeId::Bybit => bybit(keys, vault, &mut request)?,
        ExchangeId::Okx => okx(keys, vault, &mut request)?,
    }
    Ok(SignedRequest {
        url: request.url,
        headers: request.headers,
        body: request.body,
    })
}

fn hex(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    bytes
        .iter()
        .flat_map(|byte| {
            [
                DIGITS[usize::from(byte >> 4)],
                DIGITS[usize::from(byte & 0xf)],
            ]
        })
        .map(char::from)
        .collect()
}

fn header<'a>(request: &'a WireRequest, name: &str) -> Result<&'a str, SignError> {
    request
        .headers
        .get(name)
        .map(String::as_str)
        .ok_or(SignError::MalformedRequest)
}

/// The header must hold the placeholder; then it gets the real value.
fn fill_header(
    request: &mut WireRequest,
    name: &str,
    placeholder: &str,
    value: String,
) -> Result<(), SignError> {
    if header(request, name)? != placeholder {
        return Err(SignError::MalformedRequest);
    }
    request.headers.insert(name.to_owned(), value);
    Ok(())
}

fn query(url: &str) -> &str {
    url.split_once('?').map_or("", |(_, query)| query)
}

/// The path and query of an absolute URL: `https://host/api/v5/x?y=1` → `/api/v5/x?y=1`.
fn path_and_query(url: &str) -> Result<&str, SignError> {
    let (_, rest) = url.split_once("://").ok_or(SignError::MalformedRequest)?;
    let start = rest.find('/').ok_or(SignError::MalformedRequest)?;
    Ok(&rest[start..])
}

fn sends_parameters_in_the_url(method: &str) -> bool {
    matches!(method, "GET" | "DELETE")
}

/// Binance: HMAC-SHA256, hex, of the query string (in the URL for GET and DELETE, in the body otherwise);
/// the signature is its last parameter.
fn binance(
    keys: &AccountKeys,
    vault: &mut impl ExchangeVault,
    request: &mut WireRequest,
) -> Result<(), SignError> {
    const SUFFIX: &str = "&signature=OBSYD_SIGNATURE";
    let in_url = sends_parameters_in_the_url(&request.method);
    let text = if in_url {
        query(&request.url)
    } else {
        request.body.as_deref().unwrap_or("")
    };
    let preimage = text
        .strip_suffix(SUFFIX)
        .ok_or(SignError::MalformedRequest)?;
    let signature = hex(&vault.exchange_mac(keys.secret, preimage.as_bytes())?);
    let target = if in_url {
        &mut request.url
    } else {
        request.body.as_mut().ok_or(SignError::MalformedRequest)?
    };
    target.truncate(target.len() - SUFFIX.len());
    target.push_str("&signature=");
    target.push_str(&signature);
    fill_header(
        request,
        "X-MBX-APIKEY",
        PLACEHOLDER_API_KEY,
        keys.api_key.clone(),
    )
}

/// Bybit v5: HMAC-SHA256, hex, of `timestamp + api key + recv window + (query for GET, body otherwise)`.
fn bybit(
    keys: &AccountKeys,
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

/// OKX: HMAC-SHA256, base64, of `ISO time + METHOD + path?query + body`; the passphrase travels in clear
/// (ADR 0028, "A+"): the vault gives it to the signer, the signer writes it into its header only.
fn okx(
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hex_is_lowercase_and_two_digits_per_byte() {
        assert_eq!(hex(&[0x00, 0x0f, 0xa0, 0xff]), "000fa0ff");
    }

    #[test]
    fn the_path_of_an_absolute_url_keeps_its_query() {
        assert_eq!(
            path_and_query("https://h.test/api/v5/a?b=1"),
            Ok("/api/v5/a?b=1")
        );
        assert_eq!(path_and_query("h.test/x"), Err(SignError::MalformedRequest));
        assert_eq!(query("https://h.test/a?x=1&y=2"), "x=1&y=2");
        assert_eq!(query("https://h.test/a"), "");
    }
}
