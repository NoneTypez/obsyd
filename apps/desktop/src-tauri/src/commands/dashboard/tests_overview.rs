use super::DashboardError;
use super::overview::{DashboardOverview, overview_with};
use crate::commands::test_fixture::{Fixture, handle, opened};

/// 19 November 2026, 12:00 UTC.
const NOW_MS: u64 = 1_795_089_600_000;

fn read(fixture: &Fixture) -> Result<DashboardOverview, DashboardError> {
    fixture
        .call(|v| Ok(overview_with(v, NOW_MS)))
        .0
        .expect("runs")
}

#[test]
fn an_open_vault_without_wallets_reads_an_empty_overview() {
    let overview = read(&opened()).expect("reads");
    assert_eq!(overview.wallets, 0);
    assert_eq!(overview.unpriced, 0);
    assert!(overview.top.is_empty());
    assert!(!overview.setup.profile && !overview.setup.keys);
    assert!(!overview.setup.sources && !overview.setup.backup);
    assert_eq!(overview.stats.profiles, 0);
    assert_eq!(overview.stats.networks, 0);
    assert_eq!(overview.stats.exchange_accounts, 0);
    assert_eq!(overview.stats.runs_done, 0);
    assert_eq!(overview.stats.runs_with_errors, 0);
    assert!(overview.todo.is_empty());
}

#[test]
fn a_locked_vault_answers_locked() {
    assert_eq!(read(&handle()), Err(DashboardError::Locked));
}
