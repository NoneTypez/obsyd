//! The time each scheme signs (Q34, ADR 0059): the policy compares it with the core's clock. A request whose
//! time cannot be read is `MalformedRequest`.

use super::schemes::{percent_decode, query};
use super::{ExchangeId, SignError, WireRequest};

/// The time of a request in milliseconds since 1970 and the receive window it asks the exchange for, if any.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Stamp {
    pub at_ms: u64,
    pub receive_window_ms: Option<u64>,
}

pub(super) fn stamp(exchange: ExchangeId, request: &WireRequest) -> Result<Stamp, SignError> {
    let url_query = query(&request.url);
    match exchange {
        ExchangeId::Binance => {
            let in_url = matches!(request.method.as_str(), "GET" | "DELETE");
            let text = if in_url {
                url_query
            } else {
                request.body.as_deref().unwrap_or("")
            };
            parameters_stamp(text)
        }
        ExchangeId::Mexc | ExchangeId::Bingx => parameters_stamp(url_query),
        ExchangeId::Bybit => Ok(Stamp {
            at_ms: number(header(request, "X-BAPI-TIMESTAMP")?)?,
            receive_window_ms: Some(number(header(request, "X-BAPI-RECV-WINDOW")?)?),
        }),
        ExchangeId::Kucoin => plain(number(header(request, "KC-API-TIMESTAMP")?)?),
        ExchangeId::Gate => plain(seconds(number(header(request, "Timestamp")?)?)?),
        ExchangeId::Okx => plain(iso_ms(header(request, "OK-ACCESS-TIMESTAMP")?)?),
        ExchangeId::Htx => {
            let text = parameter(url_query, "Timestamp").ok_or(SignError::MalformedRequest)?;
            plain(iso_ms(&percent_decode(text)?)?)
        }
    }
}

fn plain(at_ms: u64) -> Result<Stamp, SignError> {
    Ok(Stamp {
        at_ms,
        receive_window_ms: None,
    })
}

fn header<'a>(request: &'a WireRequest, name: &str) -> Result<&'a str, SignError> {
    request
        .headers
        .get(name)
        .map(String::as_str)
        .ok_or(SignError::MalformedRequest)
}

/// The value of `name` in `a=1&b=2`; a parameter named twice is not trusted.
fn parameter<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    let mut values = text
        .split('&')
        .filter_map(|part| part.split_once('='))
        .filter(|(key, _)| *key == name)
        .map(|(_, value)| value);
    let value = values.next()?;
    values.next().is_none().then_some(value)
}

fn parameters_stamp(text: &str) -> Result<Stamp, SignError> {
    let at = parameter(text, "timestamp").ok_or(SignError::MalformedRequest)?;
    let window = parameter(text, "recvWindow").map(number).transpose()?;
    Ok(Stamp {
        at_ms: number(at)?,
        receive_window_ms: window,
    })
}

/// Decimal digits only (no sign, no spaces), as the exchanges write their times.
fn number(text: &str) -> Result<u64, SignError> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(SignError::MalformedRequest);
    }
    text.parse().map_err(|_| SignError::MalformedRequest)
}

fn seconds(value: u64) -> Result<u64, SignError> {
    value.checked_mul(1000).ok_or(SignError::MalformedRequest)
}

fn digits(text: &str, from: usize, to: usize) -> Result<u64, SignError> {
    number(text.get(from..to).ok_or(SignError::MalformedRequest)?)
}

/// `YYYY-MM-DDTHH:MM:SS`, optionally `.mmm` and `Z`, in UTC (OKX and HTX) → milliseconds since 1970.
pub(super) fn iso_ms(text: &str) -> Result<u64, SignError> {
    let bytes = text.as_bytes();
    let shape = [(4, b'-'), (7, b'-'), (10, b'T'), (13, b':'), (16, b':')];
    if bytes.len() < 19 || shape.iter().any(|&(at, mark)| bytes[at] != mark) {
        return Err(SignError::MalformedRequest);
    }
    let (year, month, day) = (
        digits(text, 0, 4)?,
        digits(text, 5, 7)?,
        digits(text, 8, 10)?,
    );
    let (hour, minute, second) = (
        digits(text, 11, 13)?,
        digits(text, 14, 16)?,
        digits(text, 17, 19)?,
    );
    let millis = match &text[19..] {
        "" | "Z" => 0,
        rest if rest.len() == 5 && rest.starts_with('.') && rest.ends_with('Z') => {
            digits(rest, 1, 4)?
        }
        rest if rest.len() == 4 && rest.starts_with('.') => digits(rest, 1, 4)?,
        _ => return Err(SignError::MalformedRequest),
    };
    let valid = (1970..=9999).contains(&year)
        && (1..=12).contains(&month)
        && (1..=31).contains(&day)
        && hour < 24
        && minute < 60
        && second < 60;
    if !valid {
        return Err(SignError::MalformedRequest);
    }
    let days = days_from_civil(year, month, day);
    Ok(((days * 24 + hour) * 60 + minute) * 60_000 + second * 1000 + millis)
}

/// Days since 1970-01-01 of a proleptic Gregorian date on or after it (H. Hinnant, `days_from_civil`).
fn days_from_civil(year: u64, month: u64, day: u64) -> u64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year / 400;
    let year_of_era = year - era * 400;
    let shifted_month = (month + 9) % 12;
    let day_of_year = (153 * shifted_month + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    era * 146_097 + day_of_era - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_times_of_okx_and_htx_read_as_milliseconds() {
        assert_eq!(iso_ms("2023-11-14T22:13:20.000Z"), Ok(1_700_000_000_000));
        assert_eq!(iso_ms("2023-11-14T22:13:20"), Ok(1_700_000_000_000));
        assert_eq!(iso_ms("1970-01-01T00:00:00Z"), Ok(0));
        assert_eq!(iso_ms("2024-02-29T12:00:00.123Z"), Ok(1_709_208_000_123));
        for bad in [
            "2023-11-14 22:13:20",
            "2023-13-14T22:13:20",
            "2023-11-14T22:13",
            "x",
        ] {
            assert_eq!(iso_ms(bad), Err(SignError::MalformedRequest), "{bad}");
        }
    }

    #[test]
    fn a_parameter_named_twice_is_not_read() {
        assert_eq!(parameter("a=1&b=2", "b"), Some("2"));
        assert_eq!(parameter("b=1&b=2", "b"), None);
        assert_eq!(parameter("ab=1", "b"), None);
    }
}
