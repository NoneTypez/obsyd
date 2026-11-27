//! Exact decimals (ADR 0033, 0039): money and amounts are digits plus a scale, never floats. The export writes
//! them as decimal text, the valuation multiplies and adds them; every digit stays.

pub fn is_digits(raw: &str) -> bool {
    !raw.is_empty() && raw.bytes().all(|byte| byte.is_ascii_digit())
}

/// `raw` digits with `decimals` of them after the point: `("1500", 3)` is `1.5`. Trailing zeros of the fraction go.
pub fn format_decimal(raw: &str, decimals: u32) -> Option<String> {
    if !is_digits(raw) {
        return None;
    }
    let scale = usize::try_from(decimals).ok()?;
    let padded = format!("{raw:0>width$}", width = scale + 1);
    let (whole, fraction) = padded.split_at(padded.len() - scale);
    let whole = whole.trim_start_matches('0');
    let whole = if whole.is_empty() { "0" } else { whole };
    let fraction = fraction.trim_end_matches('0');
    Some(if fraction.is_empty() {
        whole.to_owned()
    } else {
        format!("{whole}.{fraction}")
    })
}

/// The sum of two digit strings of any length.
pub(crate) fn add_digits(left: &str, right: &str) -> String {
    let (mut a, mut b) = (left.bytes().rev(), right.bytes().rev());
    let mut out = Vec::with_capacity(left.len().max(right.len()) + 1);
    let mut carry = 0;
    loop {
        let (x, y) = (a.next(), b.next());
        if x.is_none() && y.is_none() && carry == 0 {
            break;
        }
        let total = x.map_or(0, |d| d - b'0') + y.map_or(0, |d| d - b'0') + carry;
        out.push(b'0' + total % 10);
        carry = total / 10;
    }
    out.reverse();
    String::from_utf8(out).unwrap_or_default()
}

/// A running exact sum: the digits and their scale.
#[derive(Default)]
pub struct DecimalSum {
    digits: Option<String>,
    scale: u32,
}

impl DecimalSum {
    pub fn add(&mut self, raw: &str, decimals: u32) -> Option<()> {
        if !is_digits(raw) {
            return None;
        }
        let scale = self.scale.max(decimals);
        let widen =
            |digits: &str, from: u32| format!("{digits}{}", "0".repeat((scale - from) as usize));
        let incoming = widen(raw, decimals);
        let total = match &self.digits {
            Some(current) => add_digits(&widen(current, self.scale), &incoming),
            None => incoming,
        };
        self.digits = Some(total);
        self.scale = scale;
        Some(())
    }

    /// The exact sum as digits and a scale, trailing zeros dropped; `None` before the first part.
    pub fn raw(&self) -> Option<(String, u32)> {
        self.digits
            .as_deref()
            .map(|digits| normalize(digits, self.scale))
    }

    pub fn finish(&self) -> Option<String> {
        format_decimal(self.digits.as_deref()?, self.scale)
    }
}

#[cfg(test)]
/// The exact sum of `(raw, decimals)` pairs; `None` for no parts or a part that is not digits.
pub fn add_decimals<'a>(parts: impl Iterator<Item = (&'a str, u32)>) -> Option<String> {
    let mut sum = DecimalSum::default();
    for (raw, decimals) in parts {
        sum.add(raw, decimals)?;
    }
    sum.finish()
}

/// Whole basis points as a percent: `-125` is `-1.25`.
pub fn percent_of_basis_points(bp: i64) -> String {
    let magnitude = format_decimal(&bp.unsigned_abs().to_string(), 2).unwrap_or_default();
    if bp < 0 {
        format!("-{magnitude}")
    } else {
        magnitude
    }
}

/// The most digits in a number read from text, and the furthest its exponent may move the point.
const MAX_TEXT_DIGITS: usize = 78;
const MAX_EXPONENT: i64 = 60;

/// Digits without leading zeros and a scale without trailing zeros of the fraction: `("01500", 3)` is `("15", 1)`.
/// Compares two exact amounts (digits and a scale) without a float.
pub fn compare_decimals(a: (&str, u32), b: (&str, u32)) -> std::cmp::Ordering {
    let scale = a.1.max(b.1);
    let widen = |(raw, from): (&str, u32)| {
        let digits = raw.trim_start_matches('0');
        format!("{digits}{}", "0".repeat((scale - from) as usize))
    };
    let (a, b) = (widen(a), widen(b));
    let (a, b) = (a.trim_start_matches('0'), b.trim_start_matches('0'));
    a.len().cmp(&b.len()).then_with(|| a.cmp(b))
}

/// The exact difference `a - b` of two amounts (digits and a scale), trailing zeros dropped; `None` when `b` is the
/// larger or a part is not digits (W07b: a worst-case fee less the one paid).
pub fn subtract(a: (&str, u32), b: (&str, u32)) -> Option<(String, u32)> {
    if !is_digits(a.0) || !is_digits(b.0) || compare_decimals(a, b) == std::cmp::Ordering::Less {
        return None;
    }
    let scale = a.1.max(b.1);
    let widen = |(raw, from): (&str, u32)| format!("{raw}{}", "0".repeat((scale - from) as usize));
    let (left, right) = (widen(a), widen(b));
    let width = left.len().max(right.len());
    let pad = |digits: &str| format!("{}{digits}", "0".repeat(width - digits.len()));
    let (left, right) = (pad(&left), pad(&right));
    let mut out = Vec::with_capacity(width);
    let mut borrow = 0_u8;
    for (x, y) in left.bytes().rev().zip(right.bytes().rev()) {
        let (x, y) = (x - b'0', y - b'0' + borrow);
        let (digit, next) = if x >= y { (x - y, 0) } else { (x + 10 - y, 1) };
        out.push(b'0' + digit);
        borrow = next;
    }
    out.reverse();
    Some(normalize(&String::from_utf8(out).ok()?, scale))
}

fn normalize(digits: &str, scale: u32) -> (String, u32) {
    let mut digits = digits.trim_start_matches('0').to_owned();
    let mut scale = scale;
    while scale > 0 && digits.ends_with('0') {
        digits.pop();
        scale -= 1;
    }
    if digits.is_empty() {
        return ("0".to_owned(), 0);
    }
    (digits, scale)
}

/// The exact product of two decimals given as digits and scales.
pub fn multiply(
    left: &str,
    left_scale: u32,
    right: &str,
    right_scale: u32,
) -> Option<(String, u32)> {
    if !is_digits(left) || !is_digits(right) {
        return None;
    }
    let (a, b): (Vec<u32>, Vec<u32>) = (
        left.bytes().rev().map(|d| u32::from(d - b'0')).collect(),
        right.bytes().rev().map(|d| u32::from(d - b'0')).collect(),
    );
    let mut out = vec![0_u32; a.len() + b.len()];
    for (i, x) in a.iter().enumerate() {
        let mut carry = 0;
        for (j, y) in b.iter().enumerate() {
            let cell = out[i + j] + x * y + carry;
            out[i + j] = cell % 10;
            carry = cell / 10;
        }
        out[i + b.len()] += carry;
    }
    let digits: String = out
        .iter()
        .rev()
        .map(|d| char::from(b'0' + u8::try_from(*d).unwrap_or(0)))
        .collect();
    Some(normalize(&digits, left_scale.checked_add(right_scale)?))
}

/// A plain positive JSON number as written (`1806.21098`, `1e-7`, `1.5E+3`) to exact digits and a scale.
pub fn parse_decimal_text(text: &str) -> Option<(String, u32)> {
    let (mantissa, exponent) = match text.find(['e', 'E']) {
        Some(at) => (&text[..at], exponent_of(&text[at + 1..])?),
        None => (text, 0),
    };
    let (whole, fraction) = match mantissa.split_once('.') {
        Some((whole, fraction)) if is_digits(fraction) => (whole, fraction),
        Some(_) => return None,
        None => (mantissa, ""),
    };
    if !is_digits(whole) || whole.len() + fraction.len() > MAX_TEXT_DIGITS {
        return None;
    }
    let scale = i64::try_from(fraction.len()).ok()? - exponent;
    let digits = format!("{whole}{fraction}");
    if scale < 0 {
        let zeros = "0".repeat(usize::try_from(-scale).ok()?);
        return Some(normalize(&format!("{digits}{zeros}"), 0));
    }
    Some(normalize(&digits, u32::try_from(scale).ok()?))
}

fn exponent_of(text: &str) -> Option<i64> {
    let (negative, digits) = match text.as_bytes().first()? {
        b'-' => (true, &text[1..]),
        b'+' => (false, &text[1..]),
        _ => (false, text),
    };
    if !is_digits(digits) || digits.len() > 3 {
        return None;
    }
    let value: i64 = digits.parse().ok()?;
    (value <= MAX_EXPONENT).then_some(if negative { -value } else { value })
}

/// A percent as text (`-0.005`, `3.0134658e-2`) in whole basis points, half away from zero: `-0.005` is `-1`.
pub fn basis_points_of_percent(text: &str) -> Option<i64> {
    let (negative, magnitude) = match text.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, text),
    };
    let (digits, scale) = parse_decimal_text(magnitude)?;
    let (digits, scale) = match scale.checked_sub(2) {
        Some(left) => (digits, left),
        None => (format!("{digits}{}", "0".repeat((2 - scale) as usize)), 0),
    };
    let scale = usize::try_from(scale).ok()?;
    let padded = format!("{digits:0>width$}", width = scale + 1);
    let (whole, dropped) = padded.split_at(padded.len() - scale);
    let mut points: i64 = whole.parse().ok()?;
    if dropped.as_bytes().first().is_some_and(|d| *d >= b'5') {
        points = points.checked_add(1)?;
    }
    Some(if negative { -points } else { points })
}
