//! Installed plugins (PL02, ADR 0082): a fresh install is off, installing the same id again updates that one row
//! and keeps the person's switch, the same code is no change, the list reads every plugin.

use super::test_support::memory_database as open_test_database;
use super::{InstallKind, PluginInstall, Plugins};

const HASH_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const HASH_B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

fn install(version: &str, hash: &str) -> PluginInstall {
    PluginInstall {
        key: "example-drop".to_owned(),
        name: "Example Drop".to_owned(),
        version: version.to_owned(),
        code_hash: hash.to_owned(),
        manifest: format!("{{\"id\":\"example-drop\",\"version\":\"{version}\"}}"),
    }
}

#[test]
fn a_fresh_install_is_off_and_listed() {
    let plugins = Plugins::new(open_test_database());
    let done = plugins
        .install(&install("1.0.0", HASH_A))
        .expect("installs");
    assert_eq!(done.kind, InstallKind::New);
    let listed = plugins.list().expect("lists");
    assert_eq!(listed.len(), 1);
    let plugin = &listed[0];
    assert_eq!(plugin.id, done.id);
    assert_eq!(
        (
            plugin.key.as_str(),
            plugin.version.as_str(),
            plugin.code_hash.as_str()
        ),
        ("example-drop", "1.0.0", HASH_A)
    );
    assert!(!plugin.enabled);
    assert!(plugin.updated_at.is_none());
}

#[test]
fn the_same_id_again_updates_the_one_row_and_keeps_the_switch() {
    let plugins = Plugins::new(open_test_database());
    let first = plugins
        .install(&install("1.0.0", HASH_A))
        .expect("installs");
    plugins.set_enabled(&first.id, true).expect("turns on");
    let second = plugins.install(&install("1.1.0", HASH_B)).expect("updates");
    assert_eq!(second.id, first.id);
    assert_eq!(
        second.kind,
        InstallKind::Updated {
            previous_hash: HASH_A.to_owned()
        }
    );
    let plugin = plugins.get(&first.id).expect("reads");
    assert_eq!(
        (
            plugin.version.as_str(),
            plugin.code_hash.as_str(),
            plugin.enabled
        ),
        ("1.1.0", HASH_B, true)
    );
    assert!(plugin.manifest.contains("1.1.0"));
    assert!(plugin.updated_at.is_some());
    assert_eq!(plugins.list().expect("lists").len(), 1);
}

#[test]
fn the_same_code_again_changes_nothing() {
    let plugins = Plugins::new(open_test_database());
    let first = plugins
        .install(&install("1.0.0", HASH_A))
        .expect("installs");
    let again = plugins
        .install(&install("1.0.0", HASH_A))
        .expect("installs");
    assert_eq!(
        (again.id, again.kind),
        (first.id.clone(), InstallKind::Same)
    );
    assert!(plugins.get(&first.id).expect("reads").updated_at.is_none());
}

#[test]
fn an_unknown_plugin_is_not_found() {
    let plugins = Plugins::new(open_test_database());
    assert!(plugins.get("00000000-0000-0000-0000-000000000000").is_err());
    assert!(plugins.by_key("nothing").expect("reads").is_none());
    assert!(
        plugins
            .set_enabled("00000000-0000-0000-0000-000000000000", true)
            .is_err()
    );
}
