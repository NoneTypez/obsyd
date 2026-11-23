//! The smart amount of a transfer (EX-08, EX-09; ADR 0020): one text that is an exact amount, a percent of the
//! balance at the source, a range with a random amount for each wallet, a range of percents, or the whole
//! balance. A port of the prototype's `amount.js` into exact decimals (digits and a scale, never a float): the
//! core decides every amount once, the window only shows it, and B01 builds its queue from the same code.
//!
//! Syntax (a number may use a dot or a comma; spaces are free; the dash is `-`, an en dash or an em dash):
//! `0.5` · `25%` · `0.002 - 0.15` · `10% - 30%` · `all` (minus the gas reserve of a native coin).

use crate::commands::spot::math::{Amount, cmp, is_zero, minus, plus, times, zero};
use crate::db::decimal::multiply;

/// The words that mean the whole balance: `tx.amount.words` of both languages of the catalog.
pub const ALL_WORDS: [&str; 4] = ["all", "max", "всё", "все"];

/// At most this many decimals in an amount the core computes (the prototype shows six).
const SHOWN_DECIMALS: u32 = 6;
/// A range draws amounts with at least this many decimals.
const RANGE_DECIMALS: u32 = 3;
/// `5^32`: a draw is a count of `2^-32`, that is of `5^32 × 10^-32`.
const FIVE_POW_32: &str = "23283064365386962890625";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Exact,
    Percent,
    Range,
    RangePercent,
    All,
}

/// What the text means: `from` and `to` are amounts of the token, or percents for the percent kinds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Parsed {
    pub kind: Kind,
    pub from: Amount,
    pub to: Option<Amount>,
    /// The most decimals typed.
    pub decimals: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AmountError {
    Empty,
    Syntax,
    Mixed,
    Order,
    Percent,
    Zero,
    Decimals,
}

/// A number as typed and whether a `%` follows it.
struct Token {
    value: Amount,
    decimals: u32,
    percent: bool,
}

/// `digits[.,digits]` at the start of `text`, then spaces, an optional `%` and spaces; the rest of the text.
fn token(text: &str) -> Option<(Token, &str)> {
    let digits = |s: &str| s.bytes().take_while(u8::is_ascii_digit).count();
    let whole = digits(text);
    let after = &text[whole..];
    let (fraction, rest) = match after.strip_prefix(['.', ',']) {
        Some(tail) => (digits(tail), &tail[digits(tail)..]),
        None => (0, after),
    };
    if whole == 0 || (fraction == 0 && rest.len() != after.len()) {
        return None;
    }
    let raw = format!(
        "{}{}",
        &text[..whole],
        &after[after.len() - rest.len() - fraction..][..fraction]
    );
    let decimals = u32::try_from(fraction).ok()?;
    let rest = rest.trim_start();
    let (percent, rest) = match rest.strip_prefix('%') {
        Some(tail) => (true, tail.trim_start()),
        None => (false, rest),
    };
    let token = Token {
        value: (raw, decimals),
        decimals,
        percent,
    };
    Some((token, rest))
}

fn hundred() -> Amount {
    ("100".to_owned(), 0)
}

/// What `text` means for a token of at most `max_decimals` decimals.
pub fn parse(text: &str, max_decimals: u32) -> Result<Parsed, AmountError> {
    let text = text.trim();
    if text.is_empty() {
        return Err(AmountError::Empty);
    }
    if ALL_WORDS.contains(&text.to_lowercase().as_str()) {
        return Ok(Parsed {
            kind: Kind::All,
            from: zero(),
            to: None,
            decimals: 0,
        });
    }
    let (first, rest) = token(text).ok_or(AmountError::Syntax)?;
    let second = match rest.strip_prefix(['-', '\u{2013}', '\u{2014}']) {
        Some(tail) => {
            let (second, end) = token(tail.trim_start()).ok_or(AmountError::Syntax)?;
            if !end.is_empty() {
                return Err(AmountError::Syntax);
            }
            Some(second)
        }
        None if rest.is_empty() => None,
        None => return Err(AmountError::Syntax),
    };
    check(&first, second.as_ref(), max_decimals)?;
    let kind = match (&second, first.percent) {
        (Some(_), true) => Kind::RangePercent,
        (Some(_), false) => Kind::Range,
        (None, true) => Kind::Percent,
        (None, false) => Kind::Exact,
    };
    Ok(Parsed {
        kind,
        decimals: first
            .decimals
            .max(second.as_ref().map_or(0, |t| t.decimals)),
        from: first.value,
        to: second.map(|t| t.value),
    })
}

/// The rules of the prototype in its order: the same unit on both sides, the token's precision, above zero,
/// a percent of at most 100, the first number below the second.
fn check(first: &Token, second: Option<&Token>, max_decimals: u32) -> Result<(), AmountError> {
    let both = || std::iter::once(first).chain(second);
    if second.is_some_and(|second| second.percent != first.percent) {
        return Err(AmountError::Mixed);
    }
    if both().any(|token| token.decimals > max_decimals) {
        return Err(AmountError::Decimals);
    }
    if both().any(|token| is_zero(&token.value)) {
        return Err(AmountError::Zero);
    }
    if first.percent && both().any(|token| cmp(&token.value, &hundred()).is_gt()) {
        return Err(AmountError::Percent);
    }
    if second.is_some_and(|second| cmp(&first.value, &second.value).is_ge()) {
        return Err(AmountError::Order);
    }
    Ok(())
}

/// A number for a seed and a key, as a count of `2^-32` in `[0, 2^32)`: FNV-1a over `seed:key`, then one
/// mulberry32 step — the draw of the prototype, so the same seed gives the same amounts.
pub fn random(seed: u32, key: &str) -> u32 {
    let mut h: u32 = 2_166_136_261;
    for unit in format!("{seed}:{key}").encode_utf16() {
        h ^= u32::from(unit);
        h = h.wrapping_mul(16_777_619);
    }
    h = h.wrapping_add(0x6D2B_79F5);
    let mut t = (h ^ (h >> 15)).wrapping_mul(1 | h);
    t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
    t ^ (t >> 14)
}

/// `value` cut to `decimals` decimals (towards zero).
fn floor_to(value: &Amount, decimals: u32) -> Amount {
    let (raw, scale) = value;
    let Some(extra) = scale.checked_sub(decimals).filter(|extra| *extra > 0) else {
        return value.clone();
    };
    let keep = raw.len().saturating_sub(extra as usize);
    let digits = if keep == 0 { "0" } else { &raw[..keep] };
    multiply(digits, decimals, "1", 0).unwrap_or_else(zero)
}

/// `value` to `decimals` decimals, a half going up.
fn round_to(value: &Amount, decimals: u32) -> Amount {
    let half = ("5".to_owned(), decimals + 1);
    floor_to(&plus(value, &half), decimals)
}

/// `from + (to - from) × draw / 2^32`.
fn between(from: &Amount, to: &Amount, draw: u32) -> Amount {
    let span = minus(to, from);
    let (raw, scale) = times(&span, &(draw.to_string(), 0));
    let part = multiply(&raw, scale + 32, FIVE_POW_32, 0).unwrap_or_else(zero);
    plus(from, &part)
}

/// `percent` percent of `balance`.
fn share(balance: &Amount, percent: &Amount) -> Amount {
    let (raw, scale) = times(balance, percent);
    (raw, scale + 2)
}

/// How one source draws its amount.
pub struct Draw<'a> {
    pub seed: u32,
    /// What tells the sources apart (the id of the wallet).
    pub key: &'a str,
    /// The precision of the token.
    pub max_decimals: u32,
    /// What a native coin keeps for gas when the whole balance goes.
    pub reserve: &'a Amount,
}

/// The amount for one source that holds `balance` of the token.
pub fn amount_for(parsed: &Parsed, balance: &Amount, draw: &Draw<'_>) -> Amount {
    let shown = draw.max_decimals.min(SHOWN_DECIMALS);
    let to = parsed.to.as_ref().unwrap_or(&parsed.from);
    match parsed.kind {
        Kind::Exact => parsed.from.clone(),
        Kind::Percent => floor_to(&share(balance, &parsed.from), shown),
        Kind::All => floor_to(&minus(balance, draw.reserve), shown),
        Kind::Range => {
            let decimals = draw.max_decimals.min(parsed.decimals.max(RANGE_DECIMALS));
            let drawn = between(&parsed.from, to, random(draw.seed, draw.key));
            round_to(&drawn, decimals)
        }
        Kind::RangePercent => {
            let percent = between(&parsed.from, to, random(draw.seed, draw.key));
            floor_to(&share(balance, &percent), shown)
        }
    }
}

/// Whether the source can pay its amount.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fit {
    Ok,
    /// The source does not hold the amount (with the reserve on top, unless the whole balance goes).
    Low,
    /// The amount rounds to nothing.
    Zero,
}

pub fn fit(parsed: &Parsed, amount: &Amount, balance: &Amount, reserve: &Amount) -> Fit {
    if is_zero(amount) {
        return Fit::Zero;
    }
    let needed = if parsed.kind == Kind::All {
        amount.clone()
    } else {
        plus(amount, reserve)
    };
    if cmp(&needed, balance).is_gt() {
        Fit::Low
    } else {
        Fit::Ok
    }
}

/// `(digits, scale)` as plain text without trailing zeros.
#[cfg(test)]
pub fn text(value: &Amount) -> String {
    let (raw, scale) = multiply(&value.0, value.1, "1", 0).unwrap_or_else(zero);
    crate::db::decimal::format_decimal(&raw, scale).unwrap_or_else(|| "0".to_owned())
}
