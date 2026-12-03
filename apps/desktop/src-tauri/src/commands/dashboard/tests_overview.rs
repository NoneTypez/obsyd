use super::DashboardError;
use super::overview::{DashboardOverview, overview_with};
use crate::commands::test_fixture::{Fixture, handle, opened};

fn read(fixture: &Fixture) -> Result<DashboardOverview, DashboardError> {
    fixture.call(|v| Ok(overview_with(v))).0.expect("runs")
}

#[test]
fn an_open_vault_without_wallets_reads_an_empty_overview() {
    let overview = read(&opened()).expect("reads");
    assert_eq!(overview.wallets, 0);
    assert_eq!(overview.unpriced, 0);
    assert!(overview.top.is_empty());
    assert!(!overview.setup.profile && !overview.setup.keys);
    assert!(!overview.setup.sources && !overview.setup.backup);
}

#[test]
fn a_locked_vault_answers_locked() {
    assert_eq!(read(&handle()), Err(DashboardError::Locked));
}
