//! Limits of a run (RN01a, ADR 0006, 0020): no run without all three, the ceiling, exact spend, any limit stops.

use super::*;

const HOUR_MS: u64 = 3_600_000;
const NOW: u64 = 1_000_000;

fn input(max_usd: Option<&str>, actions: Option<u32>, hours: Option<u32>) -> LimitInput {
    LimitInput {
        max_usd: max_usd.map(str::to_owned),
        max_actions: actions,
        hours,
    }
}

fn limits(max_usd: &str, actions: u32, hours: u32) -> RunLimits {
    RunLimits::new(&input(Some(max_usd), Some(actions), Some(hours)), NOW).expect("valid limits")
}

fn usd(text: &str) -> Usd {
    Usd::parse(text).expect("a decimal")
}

#[test]
fn a_run_without_any_one_limit_is_refused() {
    let missing = [
        (input(None, Some(150), Some(6)), LimitKind::Spend),
        (input(Some("800"), None, Some(6)), LimitKind::Actions),
        (input(Some("800"), Some(150), None), LimitKind::Time),
    ];
    for (input, kind) in missing {
        assert_eq!(RunLimits::new(&input, NOW), Err(LimitError::Missing(kind)));
    }
}

#[test]
fn zero_limits_and_unreadable_amounts_are_refused() {
    let refused = [
        (
            input(Some("0"), Some(150), Some(6)),
            LimitError::Zero(LimitKind::Spend),
        ),
        (
            input(Some("0.00"), Some(150), Some(6)),
            LimitError::Zero(LimitKind::Spend),
        ),
        (
            input(Some("800"), Some(0), Some(6)),
            LimitError::Zero(LimitKind::Actions),
        ),
        (
            input(Some("800"), Some(150), Some(0)),
            LimitError::Zero(LimitKind::Time),
        ),
        (input(Some("-5"), Some(150), Some(6)), LimitError::BadAmount),
        (
            input(Some("12,5"), Some(150), Some(6)),
            LimitError::BadAmount,
        ),
        (input(Some(""), Some(150), Some(6)), LimitError::BadAmount),
    ];
    for (input, error) in refused {
        assert_eq!(RunLimits::new(&input, NOW), Err(error));
    }
}

#[test]
fn the_spend_limit_is_at_most_the_ceiling_of_five_thousand_dollars() {
    assert!(RunLimits::new(&input(Some("5000"), Some(1), Some(1)), NOW).is_ok());
    assert_eq!(
        RunLimits::new(&input(Some("5000.01"), Some(1), Some(1)), NOW),
        Err(LimitError::AboveCeiling)
    );
    assert_eq!(
        RunLimits::new(&input(Some("6000"), Some(1), Some(1)), NOW),
        Err(LimitError::AboveCeiling)
    );
}

#[test]
fn the_time_limit_is_at_most_a_week() {
    let week = RunLimits::new(&input(Some("800"), Some(1), Some(MAX_HOURS)), NOW).expect("a week");
    assert_eq!(week.deadline_ms(), NOW + u64::from(MAX_HOURS) * HOUR_MS);
    assert_eq!(
        RunLimits::new(&input(Some("800"), Some(1), Some(MAX_HOURS + 1)), NOW),
        Err(LimitError::TooLong)
    );
}

#[test]
fn the_defaults_are_those_of_the_reference_and_valid() {
    let defaults = LimitInput::defaults();
    assert_eq!(defaults, input(Some("800"), Some(150), Some(6)));
    let limits = RunLimits::new(&defaults, NOW).expect("defaults are valid");
    assert_eq!(limits.max_usd(), &usd("800"));
    assert_eq!(limits.max_actions(), 150);
    assert_eq!(limits.deadline_ms(), NOW + 6 * HOUR_MS);
}

#[test]
fn a_cost_that_fits_exactly_is_allowed_and_one_cent_more_is_the_spend_limit() {
    let limits = limits("10", 100, 6);
    let mut tally = Tally::default();
    tally.record(&usd("9.99"));
    assert_eq!(check(&limits, &tally, &usd("0.01"), NOW), Ok(()));
    assert_eq!(
        check(&limits, &tally, &usd("0.010000000000000001"), NOW),
        Err(LimitHit::Spend)
    );
}

#[test]
fn the_tally_adds_exactly_and_counts_every_action() {
    let mut tally = Tally::default();
    tally.record(&usd("0.1"));
    tally.record(&usd("0.2"));
    tally.record(&usd("0.000000000000000001"));
    assert_eq!(tally.spent(), &usd("0.300000000000000001"));
    assert_eq!(tally.actions(), 3);
}

#[test]
fn the_action_limit_stops_the_next_action() {
    let limits = limits("800", 2, 6);
    let mut tally = Tally::default();
    tally.record(&usd("1"));
    assert_eq!(limits.exhausted(&tally), None);
    assert_eq!(check(&limits, &tally, &usd("1"), NOW), Ok(()));
    tally.record(&usd("1"));
    assert_eq!(limits.exhausted(&tally), Some(LimitHit::Actions));
    assert_eq!(
        check(&limits, &tally, &usd("0"), NOW),
        Err(LimitHit::Actions)
    );
}

#[test]
fn the_deadline_stops_at_its_millisecond_and_wins_over_the_other_limits() {
    let limits = limits("1", 1, 1);
    let tally = Tally::default();
    let deadline = NOW + HOUR_MS;
    assert_eq!(check(&limits, &tally, &usd("0"), deadline - 1), Ok(()));
    assert_eq!(
        check(&limits, &tally, &usd("0"), deadline),
        Err(LimitHit::Deadline)
    );
    assert_eq!(
        check(&limits, &tally, &usd("5"), deadline),
        Err(LimitHit::Deadline)
    );
    assert!(!limits.expired(deadline - 1));
    assert!(limits.expired(deadline));
}

#[test]
fn usd_amounts_keep_every_digit_as_text() {
    assert_eq!(usd("800.50").to_text(), "800.5");
    assert_eq!(
        usd("0.000000000000000001").to_text(),
        "0.000000000000000001"
    );
    assert_eq!(usd("0").to_text(), "0");
    assert_eq!(usd("800").raw(), ("800", 0));
    assert_eq!(usd("12.340").raw(), ("1234", 2));
}

#[test]
fn a_settled_action_counts_what_it_paid_in_place_of_its_worst_case() {
    let mut tally = Tally::default();
    tally.record(&usd("0.1386"));
    tally.record(&usd("2"));
    tally.settle(&usd("0.1386"), &usd("0.12600504"));
    assert_eq!(tally.spent(), &usd("2.12600504"));
    assert_eq!(tally.actions(), 2);
    // A fee above the worst case (an L1 data fee) counts as paid.
    tally.settle(&usd("2"), &usd("2.5"));
    assert_eq!(tally.spent(), &usd("2.62600504"));
    // A worst case the tally does not hold changes nothing.
    tally.settle(&usd("10"), &usd("0"));
    assert_eq!(tally.spent(), &usd("2.62600504"));
}
