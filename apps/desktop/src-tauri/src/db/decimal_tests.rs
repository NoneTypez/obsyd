//! Exact multiplication, sums and parsing of decimal text (D01, ADR 0039): digit strings, never floats.

use std::cmp::Ordering;

use super::decimal::{
    DecimalSum, basis_points_of_percent, compare_decimals, multiply, parse_decimal_text, subtract,
};

fn pair(raw: &str, scale: u32) -> Option<(String, u32)> {
    Some((raw.to_owned(), scale))
}

#[test]
fn a_product_keeps_every_digit_and_drops_trailing_zeros() {
    // 1.5 ETH at 1806.21098 $ is 2709.31647 $.
    assert_eq!(
        multiply("1500000000000000000", 18, "180621098", 5),
        pair("270931647", 5)
    );
    // 2.5 USDC at 0.9998889110000001 $.
    assert_eq!(
        multiply("2500000", 6, "9998889110000001", 16),
        pair("249972227750000025", 17)
    );
    let big = "9".repeat(78);
    let (digits, scale) = multiply(&big, 0, &big, 0).expect("multiplies");
    assert_eq!(digits.len(), 156);
    assert!(digits.starts_with("99999") && digits.ends_with("00001"));
    assert_eq!(scale, 0);
}

#[test]
fn a_zero_product_is_plain_zero_and_bad_digits_are_refused() {
    assert_eq!(multiply("0", 18, "180621098", 5), pair("0", 0));
    assert_eq!(multiply("000", 2, "5", 0), pair("0", 0));
    assert_eq!(multiply("12", 0, "1.5", 0), None);
    assert_eq!(multiply("", 0, "1", 0), None);
}

#[test]
fn a_sum_gives_its_digits_and_scale() {
    let mut sum = DecimalSum::default();
    assert_eq!(sum.raw(), None, "no parts, no sum");
    sum.add("270931647", 5).expect("adds");
    sum.add("249972227750000025", 17).expect("adds");
    assert_eq!(sum.raw(), pair("271181619227750000025", 17));
    let mut zero = DecimalSum::default();
    zero.add("000", 3).expect("adds");
    assert_eq!(zero.raw(), pair("0", 0));
}

#[test]
fn decimal_text_from_a_json_number_is_read_exactly() {
    assert_eq!(parse_decimal_text("1806.21098"), pair("180621098", 5));
    assert_eq!(parse_decimal_text("1807"), pair("1807", 0));
    assert_eq!(parse_decimal_text("1e-7"), pair("1", 7));
    assert_eq!(parse_decimal_text("1.5E+3"), pair("1500", 0));
    assert_eq!(parse_decimal_text("2.50e2"), pair("250", 0));
    assert_eq!(parse_decimal_text("0.000100"), pair("1", 4));
    assert_eq!(parse_decimal_text("0"), pair("0", 0));
}

#[test]
fn text_that_is_not_a_plain_positive_number_is_refused() {
    let long = "1".repeat(79);
    for bad in [
        "-1", "+1", "NaN", "Infinity", "", ".5", "5.", "1e", "1e+", "0x10", "1,5", " 1", "1e999",
        "1e-999", &long,
    ] {
        assert_eq!(parse_decimal_text(bad), None, "{bad:?}");
    }
}

#[test]
fn a_percent_becomes_whole_basis_points_rounding_half_away_from_zero() {
    assert_eq!(basis_points_of_percent("0.6566448210687557"), Some(66));
    assert_eq!(basis_points_of_percent("-0.005"), Some(-1));
    assert_eq!(basis_points_of_percent("0.005"), Some(1));
    assert_eq!(basis_points_of_percent("-0.0049"), Some(0));
    assert_eq!(basis_points_of_percent("-12.5"), Some(-1250));
    assert_eq!(basis_points_of_percent("3.0134658e-2"), Some(3));
    assert_eq!(basis_points_of_percent("0"), Some(0));
    assert_eq!(basis_points_of_percent("1e30"), None, "out of range");
    assert_eq!(basis_points_of_percent("abc"), None);
}

#[test]
fn decimals_of_different_scales_compare_exactly() {
    assert_eq!(
        compare_decimals(("102384", 1), ("5000", 0)),
        Ordering::Greater
    );
    assert_eq!(compare_decimals(("500", 2), ("5", 0)), Ordering::Equal);
    assert_eq!(compare_decimals(("0050", 1), ("5", 0)), Ordering::Equal);
    assert_eq!(compare_decimals(("99", 2), ("1", 0)), Ordering::Less);
    assert_eq!(
        compare_decimals(("123456789012345678901234567890", 18), ("123456789012", 0)),
        Ordering::Greater
    );
}

#[test]
fn a_difference_is_exact_across_scales_and_never_below_zero() {
    // 0.1386 $ worst case less 0.12600504 $ paid (W07b).
    assert_eq!(subtract(("1386", 4), ("12600504", 8)), pair("1259496", 8));
    assert_eq!(subtract(("5", 0), ("5", 0)), pair("0", 0));
    assert_eq!(
        subtract(("100000000000000000000001", 0), ("1", 0)),
        pair("100000000000000000000000", 0)
    );
    assert_eq!(subtract(("1", 2), ("2", 2)), None);
    assert_eq!(subtract(("1x", 0), ("1", 0)), None);
}
