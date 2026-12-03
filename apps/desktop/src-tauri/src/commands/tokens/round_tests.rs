//! The daily token search (N09, ADR 0098): due when it never ran, then a day after the last one.

use super::round::{discovered, discovery_due};
use crate::db::test_support::memory_database;

#[test]
fn the_search_is_due_first_then_once_a_day() {
    let database = memory_database();
    assert!(discovery_due(&database, "2026-12-03T10:00:00Z").expect("reads"));
    discovered(&database, "2026-12-03T10:00:00Z").expect("writes");
    assert!(!discovery_due(&database, "2026-12-04T09:59:59Z").expect("reads"));
    assert!(discovery_due(&database, "2026-12-04T10:00:00Z").expect("reads"));
}
