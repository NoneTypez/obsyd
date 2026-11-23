//! Exact amounts of the spot flows (E07): digits and a scale, never a float. Quantities go down to the exchange's
//! step; the fee of a sale is 0.1 % of its value ([[0020]], `SELL_FEE_BPS`).

use std::cmp::Ordering;

use crate::db::decimal::{DecimalSum, compare_decimals, is_digits, multiply, parse_decimal_text};

/// An exact non-negative amount: digits and a scale.
pub type Amount = (String, u32);

/// The fee of a sale and an order in basis points: 0.1 % ([[0020]], changed only on request).
pub const SELL_FEE_BPS: u32 = 10;

/// Plain decimal text (`1000`, `0.83`, `0`): no sign or exponent.
pub fn parse(text: &str) -> Option<Amount> {
    let (whole, fraction) = text.split_once('.').unwrap_or((text, "0"));
    if !is_digits(whole) || !is_digits(fraction) {
        return None;
    }
    parse_decimal_text(text)
}

pub fn zero() -> Amount {
    ("0".to_owned(), 0)
}

pub fn is_zero(value: &Amount) -> bool {
    value.0.bytes().all(|b| b == b'0')
}

pub fn cmp(a: &Amount, b: &Amount) -> Ordering {
    compare_decimals((&a.0, a.1), (&b.0, b.1))
}

pub fn times(a: &Amount, b: &Amount) -> Amount {
    multiply(&a.0, a.1, &b.0, b.1).unwrap_or_else(zero)
}

pub fn plus(a: &Amount, b: &Amount) -> Amount {
    let mut sum = DecimalSum::default();
    sum.add(&a.0, a.1);
    sum.add(&b.0, b.1);
    sum.raw().unwrap_or_else(zero)
}

pub fn minus(a: &Amount, b: &Amount) -> Amount {
    let scale = a.1.max(b.1);
    match (units(a, scale), units(b, scale)) {
        (Some(x), Some(y)) if x >= y => from_units(x - y, scale),
        _ => zero(),
    }
}

pub fn min(a: &Amount, b: &Amount) -> Amount {
    if cmp(a, b) == Ordering::Greater {
        b.clone()
    } else {
        a.clone()
    }
}

/// The fee of `value`: `SELL_FEE_BPS` basis points.
pub fn fee_of(value: &Amount) -> Amount {
    times(value, &(SELL_FEE_BPS.to_string(), 4))
}

/// The value as an integer count of `10^-scale`; none when it does not fit.
fn units(value: &Amount, scale: u32) -> Option<u128> {
    let extra = scale.checked_sub(value.1)?;
    let digits = format!("{}{}", value.0, "0".repeat(extra as usize));
    digits.parse().ok()
}

fn from_units(units: u128, scale: u32) -> Amount {
    multiply(&units.to_string(), scale, "1", 0).unwrap_or_else(zero)
}

/// `value` down to a whole number of `step`s (a zero step leaves it).
pub fn round_down(value: &Amount, step: &Amount) -> Amount {
    if is_zero(step) {
        return value.clone();
    }
    let scale = value.1.max(step.1);
    match (units(value, scale), units(step, scale)) {
        (Some(v), Some(s)) if s > 0 => from_units(v / s * s, scale),
        _ => zero(),
    }
}

/// `(digits, scale)` as plain text: `("125", 2)` → `1.25`.
pub fn text(value: &Amount) -> String {
    crate::db::decimal::format_decimal(&value.0, value.1).unwrap_or_else(|| "0".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn a(text: &str) -> Amount {
        parse(text).expect("plain")
    }

    #[test]
    fn rounds_down_to_the_step() {
        assert_eq!(text(&round_down(&a("4120.2"), &a("0.1"))), "4120.2");
        assert_eq!(text(&round_down(&a("4120.27"), &a("0.1"))), "4120.2");
        assert_eq!(text(&round_down(&a("0.05"), &a("0.1"))), "0");
        assert_eq!(text(&round_down(&a("15400"), &a("1"))), "15400");
        assert_eq!(text(&round_down(&a("7"), &a("0"))), "7");
    }

    #[test]
    fn values_and_fees_are_exact() {
        assert_eq!(text(&times(&a("1000"), &a("0.82"))), "820");
        assert_eq!(text(&fee_of(&a("820"))), "0.82");
        assert_eq!(text(&minus(&a("820"), &a("0.82"))), "819.18");
        assert_eq!(text(&minus(&a("1"), &a("2"))), "0");
        assert_eq!(text(&plus(&a("0.1"), &a("0.2"))), "0.3");
        assert_eq!(cmp(&a("1000.0"), &a("1000")), Ordering::Equal);
        assert_eq!(parse("1e3"), None);
        assert_eq!(parse("-1"), None);
        assert_eq!(text(&min(&a("5"), &a("3"))), "3");
    }
}
