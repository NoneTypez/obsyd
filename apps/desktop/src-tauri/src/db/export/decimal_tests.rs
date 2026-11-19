//! Exact decimals for the export (ADR 0033): digit strings, never floats.

use super::decimal::register;
use crate::db::decimal::{add_decimals, format_decimal, percent_of_basis_points};
use crate::db::test_support::memory_database;

#[test]
fn raw_digits_and_a_scale_become_an_exact_decimal() {
    assert_eq!(
        format_decimal("1500000000000000000", 18).as_deref(),
        Some("1.5")
    );
    assert_eq!(
        format_decimal("1", 18).as_deref(),
        Some("0.000000000000000001")
    );
    assert_eq!(format_decimal("123400", 2).as_deref(), Some("1234"));
    assert_eq!(format_decimal("0000", 6).as_deref(), Some("0"));
    assert_eq!(format_decimal("42", 0).as_deref(), Some("42"));
    assert_eq!(format_decimal("007", 1).as_deref(), Some("0.7"));
}

#[test]
fn every_digit_survives_beyond_the_range_of_floats_and_u128() {
    let raw = "123456789012345678901234567890123456789012345678901";
    assert_eq!(
        format_decimal(raw, 18).as_deref(),
        Some("123456789012345678901234567890123.456789012345678901")
    );
}

#[test]
fn a_raw_value_that_is_not_digits_is_refused() {
    assert_eq!(format_decimal("1.5", 2), None);
    assert_eq!(format_decimal("-1", 2), None);
    assert_eq!(format_decimal("", 2), None);
}

#[test]
fn sums_of_different_scales_are_exact() {
    let parts = [("150", 2), ("25", 1), ("1", 6)];
    assert_eq!(
        add_decimals(parts.iter().map(|(r, d)| (*r, *d))).as_deref(),
        Some("4.000001")
    );
    let huge = "9".repeat(60);
    let sum = add_decimals([(huge.as_str(), 0), ("1", 0)].into_iter());
    assert_eq!(sum, Some(format!("1{}", "0".repeat(60))));
}

#[test]
fn an_empty_sum_has_no_value() {
    assert_eq!(add_decimals(std::iter::empty()), None);
}

#[test]
fn basis_points_become_a_percent() {
    assert_eq!(percent_of_basis_points(-125), "-1.25");
    assert_eq!(percent_of_basis_points(240), "2.4");
    assert_eq!(percent_of_basis_points(0), "0");
    assert_eq!(percent_of_basis_points(-5), "-0.05");
}

#[test]
fn the_sql_functions_format_sum_and_pass_null_through() {
    let database = memory_database();
    let row = database
        .with(|conn| {
            register(conn)?;
            Ok(conn.query_row(
                "SELECT obsyd_decimal('2500', 3), obsyd_decimal(NULL, NULL), obsyd_percent(-125), \
                 (SELECT obsyd_decimal_sum(r, d) FROM (SELECT '150' AS r, 2 AS d UNION ALL SELECT '25', 1)), \
                 (SELECT obsyd_decimal_sum(r, d) FROM (SELECT '1' AS r, 0 AS d WHERE 0))",
                [],
                |row| {
                    Ok((
                        row.get::<_, Option<String>>(0)?,
                        row.get::<_, Option<String>>(1)?,
                        row.get::<_, Option<String>>(2)?,
                        row.get::<_, Option<String>>(3)?,
                        row.get::<_, Option<String>>(4)?,
                    ))
                },
            )?)
        })
        .expect("the query runs");
    assert_eq!(
        row,
        (
            Some("2.5".into()),
            None,
            Some("-1.25".into()),
            Some("4".into()),
            None
        )
    );
}
