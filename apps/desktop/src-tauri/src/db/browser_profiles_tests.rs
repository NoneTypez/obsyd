//! The folders of the profiles' browsers (PL03): a profile's folder goes with the profile, all of them go with a wipe,
//! and only a folder named by a row id is ever removed.

use std::fs;

use super::*;
use crate::db::test_support::TempDir;

const P1: &str = "0b5a6c1e-2f3d-4a4b-8c5d-6e7f8091a2b3";
const P2: &str = "1c6b7d2f-3a4e-4b5c-9d6e-7f8091a2b3c4";

fn with_profiles(root: &Path) {
    for id in [P1, P2] {
        let dir = root.join(id).join("Default");
        fs::create_dir_all(&dir).expect("creates");
        fs::write(dir.join("Cookies"), b"fictional cookies").expect("writes");
    }
}

#[test]
fn a_profile_s_folder_is_removed_and_the_others_stay() {
    let scratch = TempDir::new();
    let root = scratch.path().join(BROWSER_FOLDER);
    with_profiles(&root);
    remove_browser_profile(&root, P1).expect("removes");
    assert!(!root.join(P1).exists());
    assert!(root.join(P2).join("Default").join("Cookies").exists());
    remove_browser_profile(&root, P1).expect("a profile without a folder is no error");
}

#[test]
fn only_a_folder_named_by_a_row_id_is_ever_removed() {
    let scratch = TempDir::new();
    let root = scratch.path().join(BROWSER_FOLDER);
    with_profiles(&root);
    let outside = scratch.path().join("obsyd.db");
    fs::write(&outside, b"stays").expect("writes");
    // Every case stays inside the scratch folder even if the check were gone: never an absolute path here.
    for id in [
        "..",
        "../obsyd.db",
        "",
        ".",
        "P1",
        "0b5a6c1e-2f3d-4a4b-8c5d/../../obsyd.db",
    ] {
        assert!(remove_browser_profile(&root, id).is_err(), "{id}");
    }
    assert!(outside.exists());
    assert!(root.join(P1).exists() && root.join(P2).exists());
}

#[test]
fn a_wipe_removes_every_profile_s_folder() {
    let scratch = TempDir::new();
    let root = scratch.path().join(BROWSER_FOLDER);
    with_profiles(&root);
    remove_browser_profiles(&root).expect("removes");
    assert!(!root.exists());
    remove_browser_profiles(&root).expect("nothing to remove is no error");
}

#[test]
fn the_store_s_wipe_takes_the_browser_folders_with_the_vault_files() {
    use crate::db::{Paths, SqliteStore};
    use crate::vault::{DbKey, OpenMode, SecretStore};

    let scratch = TempDir::new();
    let paths = Paths::in_dir(scratch.path());
    assert_eq!(paths.browsers, scratch.path().join(BROWSER_FOLDER));
    with_profiles(&paths.browsers);
    let mut store = SqliteStore::new(paths.clone());
    store
        .open(&DbKey::for_tests(7), OpenMode::Create)
        .expect("creates");
    store.close();
    store.wipe().expect("wipes");
    assert!(!paths.database.exists());
    assert!(!paths.browsers.exists());
}

#[test]
fn a_database_installed_from_a_backup_takes_the_browser_folders_of_the_old_profiles_away() {
    use crate::db::{Paths, SqliteStore};
    use crate::vault::{DbKey, OpenMode, RestoreMode, SecretStore};

    let scratch = TempDir::new();
    let paths = Paths::in_dir(scratch.path());
    let mut store = SqliteStore::new(paths.clone());
    let key = DbKey::for_tests(7);
    store.open(&key, OpenMode::Create).expect("creates");
    let snapshot = store.snapshot().expect("snapshots");
    // A profile id of the old database may name another profile in the backup: its cookies must not follow.
    with_profiles(&paths.browsers);
    store
        .install_database(&snapshot, &key, RestoreMode::ReplaceExisting)
        .expect("installs");
    assert!(!paths.browsers.exists());
    assert!(paths.database.exists());
}
