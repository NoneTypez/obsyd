//! D02 (ADR 0048): the automatic refresh comes five minutes after the last refresh of any kind.

use std::time::Duration;

use super::auto::{AUTO_REFRESH_PERIOD, AutoRefresh};

const MINUTE: u64 = 60_000;

#[test]
fn the_first_automatic_refresh_is_due_at_once() {
    assert!(AutoRefresh::default().due(0));
}

#[test]
fn the_next_one_comes_five_minutes_after_the_last_refresh_of_any_kind() {
    assert_eq!(AUTO_REFRESH_PERIOD, Duration::from_secs(5 * 60));
    let auto = AutoRefresh::default();
    auto.ran(10 * MINUTE);
    assert!(!auto.due(10 * MINUTE + 5 * MINUTE - 1));
    assert!(auto.due(15 * MINUTE));
    auto.ran(14 * MINUTE);
    assert!(
        !auto.due(15 * MINUTE),
        "a manual refresh moves the next one"
    );
    assert!(auto.due(19 * MINUTE));
}

#[test]
fn the_ticker_waits_its_tick_or_ends_on_stop() {
    let auto = AutoRefresh::default();
    assert!(auto.wait(Duration::from_millis(5)), "a tick");
    auto.stop();
    assert!(!auto.wait(Duration::from_secs(5)), "stopped: no more ticks");
}
