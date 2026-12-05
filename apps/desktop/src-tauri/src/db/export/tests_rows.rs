//! Criterion 2 of O02: any data set can leave in part. For every one of the 17 sets of the fixture, the rows chosen
//! by id are exactly those rows, an id the set does not hold is ignored, and no choice reads every row.

use super::fixture;
use super::reader::Exports;
use super::registry::ALL_SETS;

#[test]
fn every_set_gives_exactly_the_chosen_rows() {
    let exports = Exports::new(fixture::database());
    for set in ALL_SETS {
        let all = exports.read(set, None, None).expect("reads every row");
        let total = exports.count(set).expect("counts");
        assert_eq!(
            all.len() as u32,
            total,
            "{set:?}: no choice reads every row"
        );
        let Some(last) = all.last() else {
            continue;
        };
        let chosen = [last.id.clone(), "no-such-row".to_owned()];
        let rows = exports
            .read(set, Some(&chosen), None)
            .expect("reads the choice");
        let ids: Vec<&str> = rows.iter().map(|row| row.id.as_str()).collect();
        assert_eq!(
            ids,
            vec![last.id.as_str()],
            "{set:?}: exactly the chosen row"
        );
    }
}

#[test]
fn the_fixture_has_rows_in_every_set_but_those_without_a_table_yet() {
    let exports = Exports::new(fixture::database());
    let empty: Vec<_> = ALL_SETS
        .into_iter()
        .filter(|set| exports.count(*set).expect("counts") == 0)
        .collect();
    assert!(
        empty.is_empty(),
        "sets without a row in the fixture: {empty:?}"
    );
}
