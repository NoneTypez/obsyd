//! The fields of a signed write (an order of E07, a withdrawal of E06), read from exactly the part of the request
//! the exchange's signature covers: the form body of Binance, the URL query of MEXC and BingX, the JSON body of
//! the others. Fields outside that part, a body that is not a flat object and a repeated name are refused, so a
//! request cannot say one thing where the core reads and another where the exchange does.

use serde::de::{Deserializer as _, MapAccess, Visitor};
use serde_json::Value;

use super::schemes::{percent_decode, query};
use super::{SignError, WireRequest};

/// Where the fields of a write are, and which are signed.
#[derive(Clone, Copy)]
pub(super) enum Carrier {
    FormBody,
    UrlQuery,
    JsonBody,
}

/// What a JSON body may hold besides text.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Numbers {
    /// Text only (orders).
    Refused,
    /// Also whole numbers without a sign, read as their digits (Bybit writes the time of a withdrawal so).
    Whole,
}

/// The fields of `request` in the part its signature covers; anything in the other part is refused.
pub(super) fn signed_fields(
    carrier: Carrier,
    request: &WireRequest,
    numbers: Numbers,
) -> Result<Fields, SignError> {
    let in_url = query(&request.url);
    let body = request.body.as_deref().unwrap_or("");
    let fields = match carrier {
        Carrier::UrlQuery if body.is_empty() => Fields::text(form_fields(in_url)?),
        Carrier::FormBody if in_url.is_empty() => Fields::text(form_fields(body)?),
        Carrier::JsonBody if in_url.is_empty() => json_fields(body, numbers)?,
        _ => return Err(SignError::MalformedRequest),
    };
    Ok(fields)
}

fn form_fields(text: &str) -> Result<Vec<(String, String)>, SignError> {
    text.split('&')
        .map(|pair| {
            let (name, value) = pair.split_once('=').ok_or(SignError::MalformedRequest)?;
            Ok((percent_decode(name)?, percent_decode(value)?))
        })
        .collect()
}

/// The fields of a flat JSON object, in order and with repeats (`serde_json::Map` would drop them).
fn json_fields(text: &str, numbers: Numbers) -> Result<Fields, SignError> {
    struct Pairs;
    impl<'de> Visitor<'de> for Pairs {
        type Value = Vec<(String, Value)>;
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("an object")
        }
        fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
            let mut pairs = Vec::new();
            while let Some(pair) = map.next_entry::<String, Value>()? {
                pairs.push(pair);
            }
            Ok(pairs)
        }
    }
    let mut reader = serde_json::Deserializer::from_str(text);
    let pairs = (&mut reader)
        .deserialize_map(Pairs)
        .map_err(|_| SignError::MalformedRequest)?;
    reader.end().map_err(|_| SignError::MalformedRequest)?;
    let mut fields = Fields::default();
    for (name, value) in pairs {
        match value {
            Value::String(text) => fields.pairs.push((name, text)),
            Value::Number(number) if numbers == Numbers::Whole && number.is_u64() => {
                fields.numbers.push(name.clone());
                fields.pairs.push((name, number.to_string()));
            }
            _ => return Err(SignError::MalformedRequest),
        }
    }
    Ok(fields)
}

/// The signed fields in order, with repeats, and the names of those that were numbers.
#[derive(Default)]
pub(super) struct Fields {
    pairs: Vec<(String, String)>,
    numbers: Vec<String>,
}

impl Fields {
    fn text(pairs: Vec<(String, String)>) -> Self {
        Self {
            pairs,
            numbers: Vec::new(),
        }
    }

    /// The names of the fields that were whole numbers in JSON.
    pub(super) fn numbers(&self) -> impl Iterator<Item = &str> {
        self.numbers.iter().map(String::as_str)
    }

    /// The value of `name`, required once.
    pub(super) fn one(&self, name: &str) -> Result<&str, SignError> {
        self.optional(name)?.ok_or(SignError::MalformedRequest)
    }

    /// The value of `name` if present; twice is `MalformedRequest`.
    pub(super) fn optional(&self, name: &str) -> Result<Option<&str>, SignError> {
        let mut found = self.pairs.iter().filter(|(field, _)| field == name);
        let first = found.next().map(|(_, value)| value.as_str());
        if found.next().is_some() {
            return Err(SignError::MalformedRequest);
        }
        Ok(first)
    }

    pub(super) fn names(&self) -> impl Iterator<Item = &str> {
        self.pairs.iter().map(|(name, _)| name.as_str())
    }
}
