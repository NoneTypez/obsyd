//! The SQL functions of the export (ADR 0033) over the exact decimals of `db::decimal`.

use rusqlite::Connection;
use rusqlite::functions::{Aggregate, Context, FunctionFlags};

use crate::db::DbError;
use crate::db::decimal::{DecimalSum, format_decimal, percent_of_basis_points};

const FLAGS: FunctionFlags = FunctionFlags::SQLITE_UTF8.union(FunctionFlags::SQLITE_DETERMINISTIC);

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
