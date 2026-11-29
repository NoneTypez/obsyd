//! The signing schemes of the eight exchanges (ADR 0028, 0059). Each builds the string to sign from the request
//! itself, asks the vault for the HMAC and writes the credentials into exactly the fields where the exchange
//! expects them. A field the scheme fills must hold its placeholder; anything else is `MalformedRequest`.

mod binance;
mod bingx;
mod bybit;
mod gate;
mod htx;
mod kucoin;
mod mexc;
mod okx;
mod text;

use super::{ExchangeId, ExchangeVault, SignError, SignedRequest, SigningKeys, WireRequest};

pub(super) use text::{hex, path_and_query, percent_decode, query, split_url};

pub(super) fn sign(
    exchange: ExchangeId,
    keys: &SigningKeys,
    vault: &mut impl ExchangeVault,
    request: WireRequest,
) -> Result<SignedRequest, SignError> {
    let mut request = request;
    match exchange {
        ExchangeId::Binance => binance::sign(keys, vault, &mut request)?,
        ExchangeId::Bybit => bybit::sign(keys, vault, &mut request)?,
        ExchangeId::Okx => okx::sign(keys, vault, &mut request)?,
        ExchangeId::Kucoin => kucoin::sign(keys, vault, &mut request)?,
        ExchangeId::Gate => gate::sign(keys, vault, &mut request)?,
        ExchangeId::Mexc => mexc::sign(keys, vault, &mut request)?,
        ExchangeId::Bingx => bingx::sign(keys, vault, &mut request)?,
        ExchangeId::Htx => htx::sign(keys, vault, &mut request)?,
    }
    Ok(SignedRequest {
        url: request.url,
        headers: request.headers,
        body: request.body,
    })
}

pub(super) fn header<'a>(request: &'a WireRequest, name: &str) -> Result<&'a str, SignError> {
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

fn sends_parameters_in_the_url(method: &str) -> bool {
    matches!(method, "GET" | "DELETE")
}

/// Binance, MEXC and BingX end the signed query with `&signature=<placeholder>`: the query without it, and the
/// same query with the hex signature in its place.
fn strip_signature_suffix(text: &str) -> Result<&str, SignError> {
    text.strip_suffix(SIGNATURE_SUFFIX)
        .ok_or(SignError::MalformedRequest)
}

const SIGNATURE_SUFFIX: &str = "&signature=OBSYD_SIGNATURE";

fn replace_signature_suffix(target: &mut String, signature: &str) {
    target.truncate(target.len() - SIGNATURE_SUFFIX.len());
    target.push_str("&signature=");
    target.push_str(signature);
}
