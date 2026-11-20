//! The profile list and the group commands (P01, ADR 0042): the list carries the groups with their counts; a group
//! is created, renamed and deleted, and deleting it keeps its profiles; nothing works while the vault is locked.

use super::{
    ProfileError, ProxyState, create_group_with, delete_group_with, list_with, rename_group_with,
};
use crate::commands::test_fixture::{handle, opened};
use crate::db::{NewProfile, Profiles};

fn add_profile(
    fixture: &crate::commands::test_fixture::Fixture,
    label: &str,
    group: Option<&str>,
) -> String {
    let (made, _) = fixture.call(|v| {
        Ok(Profiles::new(v.store_mut().database()).create(NewProfile {
            label: label.to_owned(),
            group_id: group.map(str::to_owned),
            proxy_id: None,
            notes: String::new(),
        }))
    });
    made.expect("runs").expect("creates")
}

#[test]
fn the_list_carries_profiles_groups_and_counts() {
    let fixture = opened();
    let (group, _) = fixture.call(|v| Ok(create_group_with(v, "Main farm")));
    let group = group.expect("runs").expect("creates");
    let id = add_profile(&fixture, "Farm 014", Some(&group));
    add_profile(&fixture, "Farm 051", None);

    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    let list = list.expect("runs").expect("lists");
    assert_eq!((list.total, list.ungrouped), (2, 1));
    assert_eq!(list.groups.len(), 1);
    assert_eq!(
        (list.groups[0].name.as_str(), list.groups[0].count),
        ("Main farm", 1)
    );
    let first = &list.profiles[0];
    assert_eq!(
        (first.id.as_str(), first.name.as_str()),
        (id.as_str(), "Farm 014")
    );
    assert_eq!(first.group_id.as_deref(), Some(group.as_str()));
    assert_eq!(first.proxy, ProxyState::None);
    assert_eq!((first.tasks.done, first.tasks.total), (0, 0));
    assert_eq!(first.usd, None);
    assert!(first.chains.is_empty());
}

#[test]
fn a_group_name_is_trimmed_and_must_not_be_empty_or_taken() {
    let fixture = opened();
    let (made, _) = fixture.call(|v| Ok(create_group_with(v, "  Main farm  ")));
    let id = made.expect("runs").expect("creates");
    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(
        list.expect("runs").expect("lists").groups[0].name,
        "Main farm"
    );

    let (empty, _) = fixture.call(|v| Ok(create_group_with(v, "   ")));
    assert_eq!(empty.expect("runs"), Err(ProfileError::NameEmpty));
    let (taken, _) = fixture.call(|v| Ok(create_group_with(v, "Main farm")));
    assert_eq!(taken.expect("runs"), Err(ProfileError::NameTaken));
    let (renamed_empty, _) = fixture.call(|v| Ok(rename_group_with(v, &id, "")));
    assert_eq!(renamed_empty.expect("runs"), Err(ProfileError::NameEmpty));
}

#[test]
fn a_group_is_renamed_and_deleted_and_its_profiles_stay() {
    let fixture = opened();
    let (group, _) = fixture.call(|v| Ok(create_group_with(v, "Main farm")));
    let group = group.expect("runs").expect("creates");
    let id = add_profile(&fixture, "Farm 014", Some(&group));

    let (renamed, _) = fixture.call(|v| Ok(rename_group_with(v, &group, " Late airdrops ")));
    renamed.expect("runs").expect("renames");
    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(
        list.expect("runs").expect("lists").groups[0].name,
        "Late airdrops"
    );

    let (deleted, _) = fixture.call(|v| Ok(delete_group_with(v, &group)));
    deleted.expect("runs").expect("deletes");
    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    let list = list.expect("runs").expect("lists");
    assert!(list.groups.is_empty());
    assert_eq!(list.profiles.len(), 1);
    assert_eq!(
        (
            list.profiles[0].id.as_str(),
            list.profiles[0].group_id.as_deref()
        ),
        (id.as_str(), None)
    );
    assert_eq!(list.ungrouped, 1);

    let (again, _) = fixture.call(|v| Ok(delete_group_with(v, &group)));
    assert_eq!(again.expect("runs"), Err(ProfileError::NotFound));
    let (missing, _) = fixture.call(|v| Ok(rename_group_with(v, &group, "Cold")));
    assert_eq!(missing.expect("runs"), Err(ProfileError::NotFound));
}

#[test]
fn nothing_works_while_the_vault_is_locked() {
    let fixture = handle();
    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(list.expect("runs").err(), Some(ProfileError::Locked));
    let (made, _) = fixture.call(|v| Ok(create_group_with(v, "Main farm")));
    assert_eq!(made.expect("runs"), Err(ProfileError::Locked));
}
