//! Reading the portfolio snapshots for the chart (D03, ADR 0049): one point per bucket of the reference grid, the
//! last snapshot of the bucket, empty buckets skipped, a family of networks summed exactly, nothing invented.

use super::test_support::memory_database;
use super::{ChartGrid, Database, HistoryPoint, PortfolioHistory, SnapshotScope, Usd};
use crate::commands::iso_utc;

/// 2026-11-21T12:00:00Z.
const NOW_MS: u64 = 1_795_262_400_000;
const MINUTE: u64 = 60_000;
const DAY_GRID: ChartGrid = ChartGrid {
    buckets: 24,
    step_secs: 3600,
};

fn at(minutes_ago: u64) -> String {
    iso_utc(NOW_MS - minutes_ago * MINUTE)
}

fn snap(database: &Database, chain: Option<&str>, raw: &str, ts: &str) {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO portfolio_snapshots (id, chain_key, usd_raw, usd_decimals, ts) \
                 VALUES (?1, ?2, ?3, 2, ?4)",
                (super::new_id(), chain, raw, ts),
            )?;
            Ok(())
        })
        .expect("inserts a snapshot");
}

fn point(raw: &str, decimals: u32, ts: &str) -> HistoryPoint {
    HistoryPoint {
        ts: ts.to_owned(),
        usd: Usd {
            raw: raw.to_owned(),
            decimals,
        },
    }
}

#[test]
fn an_empty_history_gives_no_points_and_no_latest_value() {
    let history = PortfolioHistory::new(memory_database());
    let now = at(0);
    assert_eq!(
        history.series(SnapshotScope::Total, &now, DAY_GRID),
        Ok(vec![])
    );
    assert_eq!(history.latest(SnapshotScope::Total), Ok(None));
    assert_eq!(
        history.latest(SnapshotScope::Network("evm")),
        Ok(None),
        "no zero is invented for a network either"
    );
}

#[test]
fn every_five_minutes_of_a_day_thin_out_to_the_last_snapshot_of_each_hour() {
    let database = memory_database();
    for minutes_ago in (0..300).map(|i| i * 5) {
        snap(
            &database,
            None,
            &(100_000 - minutes_ago).to_string(),
            &at(minutes_ago),
        );
    }
    let points = PortfolioHistory::new(database)
        .series(SnapshotScope::Total, &at(0), DAY_GRID)
        .expect("reads");
    assert_eq!(points.len(), 24);
    // The newest bucket is [now − 1 h, now]: its last snapshot is now itself.
    assert_eq!(points.last(), Some(&point("1000", 0, &at(0))));
    // The oldest bucket ends 23 h ago; its last snapshot is 23 h ago (1380 minutes).
    assert_eq!(points.first(), Some(&point("9862", 1, &at(1380))));
    assert!(points.windows(2).all(|pair| pair[0].ts < pair[1].ts));
}

#[test]
fn empty_buckets_are_skipped_and_older_snapshots_stay_out_of_the_period() {
    let database = memory_database();
    snap(&database, None, "500", &at(25 * 60));
    snap(&database, None, "700", &at(10 * 60));
    snap(&database, None, "900", &at(5));
    let history = PortfolioHistory::new(database);
    let points = history
        .series(SnapshotScope::Total, &at(0), DAY_GRID)
        .expect("reads");
    assert_eq!(points, vec![point("7", 0, &at(600)), point("9", 0, &at(5))]);
    assert_eq!(
        history.latest(SnapshotScope::Total),
        Ok(Some(point("9", 0, &at(5))))
    );
}

#[test]
fn a_family_sums_its_networks_exactly_and_a_network_reads_alone() {
    let database = memory_database();
    for (minutes_ago, one, arbitrum) in [(90, "123", "1"), (30, "200", "5")] {
        snap(&database, Some("evm:1"), one, &at(minutes_ago));
        snap(&database, Some("evm:42161"), arbitrum, &at(minutes_ago));
        snap(&database, Some("evmx:1"), "99999", &at(minutes_ago));
        snap(&database, None, "1", &at(minutes_ago));
    }
    let history = PortfolioHistory::new(database);
    let family = history
        .series(SnapshotScope::Network("evm"), &at(0), DAY_GRID)
        .expect("reads");
    assert_eq!(
        family,
        vec![point("124", 2, &at(90)), point("205", 2, &at(30))]
    );
    let alone = history
        .series(SnapshotScope::Network("evm:42161"), &at(0), DAY_GRID)
        .expect("reads");
    assert_eq!(alone, vec![point("1", 2, &at(90)), point("5", 2, &at(30))]);
    assert_eq!(
        history.latest(SnapshotScope::Network("evm")),
        Ok(Some(point("205", 2, &at(30))))
    );
    assert_eq!(history.latest(SnapshotScope::Network("evm:10")), Ok(None));
}
