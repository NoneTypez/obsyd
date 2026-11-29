//! Text helpers of the schemes: hex, the parts of a URL, percent-encoding. Own code, no crate (ADR 0028).

use super::SignError;

pub(in crate::signer::exchange) fn hex(bytes: &[u8]) -> String {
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

pub(in crate::signer::exchange) fn query(url: &str) -> &str {
    url.split_once('?').map_or("", |(_, query)| query)
}

/// The path and query of an absolute URL: `https://host/api/v5/x?y=1` → `/api/v5/x?y=1`.
pub(in crate::signer::exchange) fn path_and_query(url: &str) -> Result<&str, SignError> {
    Ok(split_url(url)?.2)
}

/// `scheme://authority/path?query` → (scheme, authority, path with its query).
pub(in crate::signer::exchange) fn split_url(url: &str) -> Result<(&str, &str, &str), SignError> {
    let (scheme, rest) = url.split_once("://").ok_or(SignError::MalformedRequest)?;
    let start = rest.find('/').ok_or(SignError::MalformedRequest)?;
    let (authority, path) = rest.split_at(start);
    if authority.is_empty() {
        return Err(SignError::MalformedRequest);
    }
    Ok((scheme, authority, path))
}

fn hex_value(digit: u8) -> Option<u8> {
    char::from(digit)
        .to_digit(16)
        .and_then(|value| u8::try_from(value).ok())
}

/// Decodes `%XX` (the raw query that Gate and BingX sign is the URL query before encoding). A broken escape or
/// a result that is not UTF-8 is `MalformedRequest`.
pub(in crate::signer::exchange) fn percent_decode(text: &str) -> Result<String, SignError> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        if bytes[at] == b'%' {
            let high = bytes.get(at + 1).copied().and_then(hex_value);
            let low = bytes.get(at + 2).copied().and_then(hex_value);
            let (Some(high), Some(low)) = (high, low) else {
                return Err(SignError::MalformedRequest);
            };
            out.push(high << 4 | low);
            at += 3;
        } else {
            out.push(bytes[at]);
            at += 1;
        }
    }
    String::from_utf8(out).map_err(|_| SignError::MalformedRequest)
}

/// Percent-encodes everything but the unreserved characters of RFC 3986, upper-case hex (HTX).
pub(super) fn percent_encode(text: &str) -> String {
    const DIGITS: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(text.len());
    for &byte in text.as_bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            out.push('%');
            out.push(char::from(DIGITS[usize::from(byte >> 4)]));
            out.push(char::from(DIGITS[usize::from(byte & 0xf)]));
        }
    }
    out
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
        assert_eq!(
            split_url("http://127.0.0.1:8080/v1/x?y=2"),
            Ok(("http", "127.0.0.1:8080", "/v1/x?y=2"))
        );
        assert_eq!(split_url("https:///x"), Err(SignError::MalformedRequest));
        assert_eq!(query("https://h.test/a?x=1&y=2"), "x=1&y=2");
        assert_eq!(query("https://h.test/a"), "");
    }

    #[test]
    fn percent_decoding_reverses_encoding_and_refuses_broken_escapes() {
        assert_eq!(
            percent_decode("T=2023-11-14T22%3A13%3A20&a=%2c+b"),
            Ok("T=2023-11-14T22:13:20&a=,+b".to_owned())
        );
        assert_eq!(percent_decode("%e2%82%ac"), Ok("€".to_owned()));
        for broken in ["%", "%4", "%zz", "%ff"] {
            assert_eq!(percent_decode(broken), Err(SignError::MalformedRequest));
        }
    }

    #[test]
    fn percent_encoding_keeps_only_unreserved_characters() {
        assert_eq!(percent_encode("aZ0-_.~"), "aZ0-_.~");
        assert_eq!(percent_encode("a/b+c=d :"), "a%2Fb%2Bc%3Dd%20%3A");
    }
}
