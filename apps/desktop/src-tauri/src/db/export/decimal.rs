//! Exact decimals for the export (ADR 0033). Money and amounts are stored as digits plus a scale; the export writes
//! them as decimal text by moving the point in the digit string. No float, no fixed width: every digit stays.

use rusqlite::Connection;
use rusqlite::functions::{Aggregate, Context, FunctionFlags};

use crate::db::DbError;

const FLAGS: FunctionFlags = FunctionFlags::SQLITE_UTF8.union(FunctionFlags::SQLITE_DETERMINISTIC);

fn is_digits(raw: &str) -> bool {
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
fn add_digits(left: &str, right: &str) -> String {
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

fn bad_value() -> rusqlite::Error {
    rusqlite::Error::UserFunctionError("a stored amount is not digits".into())
}

fn scale_of(ctx: &Context<'_>, index: usize) -> rusqlite::Result<u32> {
    u32::try_from(ctx.get::<i64>(index)?).map_err(|_| bad_value())
}

struct SumOfDecimals;

impl Aggregate<DecimalSum, Option<String>> for SumOfDecimals {
    fn init(&self, _: &mut Context<'_>) -> rusqlite::Result<DecimalSum> {
        Ok(DecimalSum::default())
    }

    /// A NULL amount (no USD value yet) is skipped.
    fn step(&self, ctx: &mut Context<'_>, sum: &mut DecimalSum) -> rusqlite::Result<()> {
        let Some(raw) = ctx.get::<Option<String>>(0)? else {
            return Ok(());
        };
        sum.add(&raw, scale_of(ctx, 1)?).ok_or_else(bad_value)
    }

    fn finalize(
        &self,
        _: &mut Context<'_>,
        sum: Option<DecimalSum>,
    ) -> rusqlite::Result<Option<String>> {
        Ok(sum.and_then(|sum| sum.finish()))
    }
}

/// `obsyd_decimal(raw, decimals)`, `obsyd_decimal_sum(raw, decimals)` and `obsyd_percent(bp)`; NULL in, NULL out.
pub fn register(conn: &Connection) -> Result<(), DbError> {
    conn.create_scalar_function("obsyd_decimal", 2, FLAGS, |ctx| {
        match ctx.get::<Option<String>>(0)? {
            Some(raw) => format_decimal(&raw, scale_of(ctx, 1)?)
                .map(Some)
                .ok_or_else(bad_value),
            None => Ok(None),
        }
    })?;
    conn.create_scalar_function("obsyd_percent", 1, FLAGS, |ctx| {
        Ok(ctx.get::<Option<i64>>(0)?.map(percent_of_basis_points))
    })?;
    conn.create_aggregate_function("obsyd_decimal_sum", 2, FLAGS, SumOfDecimals)?;
    Ok(())
}
