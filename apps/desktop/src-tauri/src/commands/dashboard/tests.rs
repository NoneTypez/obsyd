use super::layout::{LayoutRefusal, check_layout};
use super::{
    DashboardError, LAYOUT_KEY, LayoutItem, layout_with, reset_layout_with, save_layout_with,
};
use crate::commands::test_fixture::{Fixture, handle, opened};
use crate::db::{ActivityLog, Settings};

fn item(id: &str, x: u32, y: u32, w: u32, h: u32) -> LayoutItem {
    LayoutItem {
        id: id.to_owned(),
        x,
        y,
        w,
        h,
    }
}

/// The prototype's `DEFAULT` layout.
fn default_layout() -> Vec<LayoutItem> {
    vec![
        item("balance", 0, 0, 6, 3),
        item("quotes", 6, 0, 3, 3),
        item("stats", 9, 0, 3, 3),
        item("top", 0, 3, 3, 3),
        item("work", 3, 3, 3, 3),
        item("projects", 6, 3, 3, 3),
        item("log", 9, 3, 3, 3),
    ]
}

fn saved(fixture: &Fixture, items: Vec<LayoutItem>) -> Result<(), DashboardError> {
    fixture
        .call(|v| Ok(save_layout_with(v, &items)))
        .0
        .expect("runs")
}

fn read(fixture: &Fixture) -> Result<Option<Vec<LayoutItem>>, DashboardError> {
    fixture.call(|v| Ok(layout_with(v))).0.expect("runs")
}

fn store_raw(fixture: &Fixture, value: &str) {
    fixture
        .call(|v| Ok(Settings::new(v.store_mut().database()).set(LAYOUT_KEY, value)))
        .0
        .expect("runs")
        .expect("writes");
}

#[test]
fn the_default_and_the_empty_layout_pass() {
    assert_eq!(check_layout(&default_layout()), Ok(()));
    assert_eq!(check_layout(&[]), Ok(()));
}

#[test]
fn a_layout_is_refused_for_each_broken_rule() {
    let mut unknown = default_layout();
    unknown.push(item("chart", 0, 6, 3, 3));
    assert_eq!(check_layout(&unknown), Err(LayoutRefusal::UnknownWidget));

    let mut twice = default_layout();
    twice.push(item("log", 0, 6, 3, 3));
    assert_eq!(check_layout(&twice), Err(LayoutRefusal::Duplicate));

    let too_small = vec![item("balance", 0, 0, 4, 3)];
    assert_eq!(check_layout(&too_small), Err(LayoutRefusal::Size));
    let too_tall = vec![item("stats", 0, 0, 3, 4)];
    assert_eq!(check_layout(&too_tall), Err(LayoutRefusal::Size));

    let past_columns = vec![item("balance", 7, 0, 6, 3)];
    assert_eq!(check_layout(&past_columns), Err(LayoutRefusal::OutOfGrid));
    let past_rows = vec![item("balance", 0, 58, 6, 3)];
    assert_eq!(check_layout(&past_rows), Err(LayoutRefusal::OutOfGrid));

    let overlap = vec![item("balance", 0, 0, 6, 3), item("top", 5, 2, 3, 3)];
    assert_eq!(check_layout(&overlap), Err(LayoutRefusal::Overlap));
}

#[test]
fn widgets_side_by_side_do_not_overlap() {
    let touching = vec![
        item("balance", 0, 0, 6, 3),
        item("top", 6, 0, 3, 3),
        item("log", 0, 3, 8, 2),
    ];
    assert_eq!(check_layout(&touching), Ok(()));
}

#[test]
fn nothing_stored_reads_as_none() {
    let fixture = opened();
    assert_eq!(read(&fixture), Ok(None));
}

#[test]
fn a_saved_layout_is_read_back_and_reset_forgets_it() {
    let fixture = opened();
    let mut layout = default_layout();
    layout[0] = item("balance", 0, 0, 8, 3);
    layout[1] = item("quotes", 8, 0, 3, 3);
    layout[2] = item("stats", 0, 6, 3, 3);
    assert_eq!(saved(&fixture, layout.clone()), Ok(()));
    assert_eq!(read(&fixture), Ok(Some(layout)));

    assert_eq!(
        fixture.call(|v| Ok(reset_layout_with(v))).0.expect("runs"),
        Ok(())
    );
    assert_eq!(read(&fixture), Ok(None));
}

/// B05 criterion 1: the layout outlives a restart — a new vault on the same files, unlocked again, reads it.
#[test]
fn a_saved_layout_outlives_a_restart_of_the_application() {
    let fixture = opened();
    let mut layout = default_layout();
    layout.retain(|i| i.id != "stats");
    layout[0] = item("balance", 0, 0, 8, 3);
    layout[1] = item("quotes", 9, 0, 3, 3);
    assert_eq!(saved(&fixture, layout.clone()), Ok(()));

    let again = fixture.restarted();
    assert_eq!(read(&again), Ok(Some(layout)));
    let empty = again.restarted();
    assert_eq!(saved(&empty, vec![]), Ok(()));
    assert_eq!(read(&empty.restarted()), Ok(Some(vec![])));
}

#[test]
fn an_empty_layout_is_kept_as_empty() {
    let fixture = opened();
    assert_eq!(saved(&fixture, vec![]), Ok(()));
    assert_eq!(read(&fixture), Ok(Some(vec![])));
}

#[test]
fn a_refused_layout_keeps_the_stored_one() {
    let fixture = opened();
    assert_eq!(saved(&fixture, default_layout()), Ok(()));
    let overlap = vec![item("balance", 0, 0, 6, 3), item("top", 0, 0, 3, 3)];
    assert_eq!(
        saved(&fixture, overlap),
        Err(DashboardError::Refused {
            reason: LayoutRefusal::Overlap
        })
    );
    assert_eq!(read(&fixture), Ok(Some(default_layout())));
}

#[test]
fn a_damaged_or_broken_stored_layout_reads_as_none() {
    let fixture = opened();
    store_raw(&fixture, "{not json");
    assert_eq!(read(&fixture), Ok(None));
    store_raw(&fixture, r#"[{"id":"chart","x":0,"y":0,"w":3,"h":3}]"#);
    assert_eq!(read(&fixture), Ok(None));
}

#[test]
fn saving_writes_no_audit() {
    let fixture = opened();
    assert_eq!(saved(&fixture, default_layout()), Ok(()));
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(50)));
    let entries = entries.expect("runs").expect("reads the log");
    assert!(entries.iter().all(|e| e.category != "dashboard"));
}

#[test]
fn a_locked_vault_answers_locked() {
    let fixture = handle();
    assert_eq!(read(&fixture), Err(DashboardError::Locked));
    assert_eq!(saved(&fixture, vec![]), Err(DashboardError::Locked));
    assert_eq!(
        fixture.call(|v| Ok(reset_layout_with(v))).0.expect("runs"),
        Err(DashboardError::Locked)
    );
}
