//! The place of the export: default names and what the window learns of the chosen path (its name only).

use std::path::PathBuf;

use super::place::{PickedExport, file_name, folder_name, pick_with};
use crate::db::ExportSet;

#[test]
fn the_default_names_carry_the_set_and_the_date() {
    assert_eq!(
        file_name(ExportSet::Wallets, "2026-11-18"),
        "obsyd-wallets-2026-11-18.csv"
    );
    assert_eq!(
        file_name(ExportSet::ExchangeBalances, "2026-11-18"),
        "obsyd-exchange-balances-2026-11-18.csv"
    );
    assert_eq!(folder_name("2026-11-18"), "obsyd-export-2026-11-18");
}

#[test]
fn a_chosen_file_is_held_and_only_its_name_goes_out() {
    let picked = PickedExport::default();
    let info = pick_with(
        &picked,
        Some(PathBuf::from("/fictional/dir/my-wallets.csv")),
        false,
        "2026-11-18",
    )
    .expect("picked");
    assert_eq!((info.name.as_str(), info.folder), ("my-wallets.csv", false));
    assert_eq!(
        picked.get().map(|p| p.path),
        Some(PathBuf::from("/fictional/dir/my-wallets.csv"))
    );
}

#[test]
fn a_chosen_folder_is_named_by_the_folder_the_core_will_make() {
    let picked = PickedExport::default();
    let info = pick_with(
        &picked,
        Some(PathBuf::from("/fictional/dir")),
        true,
        "2026-11-18",
    )
    .expect("picked");
    assert_eq!(
        (info.name.as_str(), info.folder),
        ("obsyd-export-2026-11-18", true)
    );
}

#[test]
fn a_closed_dialog_changes_nothing() {
    let picked = PickedExport::default();
    pick_with(
        &picked,
        Some(PathBuf::from("/fictional/a.csv")),
        false,
        "2026-11-18",
    );
    assert!(pick_with(&picked, None, true, "2026-11-18").is_none());
    assert_eq!(
        picked.get().map(|p| (p.path, p.folder)),
        Some((PathBuf::from("/fictional/a.csv"), false))
    );
    picked.clear();
    assert!(picked.get().is_none());
}
