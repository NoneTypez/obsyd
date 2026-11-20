//! Profile groups (P01, ADR 0042): renamed and deleted; deleting a group keeps its profiles, now without a group.

use super::test_support::memory_database;
use super::{DbError, NewProfile, Profiles, Violation};

fn profile(profiles: &Profiles, label: &str, group_id: Option<String>) -> String {
    profiles
        .create(NewProfile {
            label: label.to_owned(),
            group_id,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile")
}

#[test]
fn a_taken_group_name_is_its_own_violation() {
    let profiles = Profiles::new(memory_database());
    profiles.create_group("Main farm").expect("creates");
    assert_eq!(
        profiles.create_group("Main farm"),
        Err(DbError::Violation(Violation::GroupNameTaken))
    );
}

#[test]
fn a_group_is_renamed() {
    let profiles = Profiles::new(memory_database());
    let id = profiles.create_group("Main farm").expect("creates");
    profiles
        .rename_group(&id, "Late airdrops")
        .expect("renames");
    let groups = profiles.groups().expect("lists");
    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].id, id);
    assert_eq!(groups[0].name, "Late airdrops");
}

#[test]
fn a_rename_to_a_taken_name_or_of_a_missing_group_is_refused() {
    let profiles = Profiles::new(memory_database());
    let first = profiles.create_group("Main farm").expect("creates");
    profiles.create_group("Second batch").expect("creates");
    assert_eq!(
        profiles.rename_group(&first, "Second batch"),
        Err(DbError::Violation(Violation::GroupNameTaken))
    );
    assert_eq!(
        profiles.rename_group("00000000-0000-4000-8000-00000000dead", "Cold"),
        Err(DbError::NotFound)
    );
}

#[test]
fn deleting_a_group_keeps_its_profiles_without_a_group() {
    let profiles = Profiles::new(memory_database());
    let group = profiles.create_group("Main farm").expect("creates");
    let other = profiles.create_group("Second batch").expect("creates");
    let inside = profile(&profiles, "Farm 014", Some(group.clone()));
    let elsewhere = profile(&profiles, "Farm 022", Some(other.clone()));
    profiles.delete_group(&group).expect("deletes");
    assert_eq!(profiles.list().expect("lists").len(), 2);
    assert_eq!(profiles.get(&inside).expect("kept").group_id, None);
    assert_eq!(
        profiles.get(&elsewhere).expect("kept").group_id,
        Some(other)
    );
    assert_eq!(profiles.groups().expect("lists").len(), 1);
    assert_eq!(profiles.delete_group(&group), Err(DbError::NotFound));
}

#[test]
fn groups_are_listed_in_the_order_they_were_made() {
    let profiles = Profiles::new(memory_database());
    let names = ["Main farm", "Second batch", "Late airdrops", "Cold storage"];
    for name in names {
        profiles.create_group(name).expect("creates");
    }
    let listed: Vec<String> = profiles
        .groups()
        .expect("lists")
        .into_iter()
        .map(|g| g.name)
        .collect();
    assert_eq!(listed, names);
}
