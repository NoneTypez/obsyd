//! Saving a source changes where the core reads the network (S02, criterion 1), the key lives in the vault and in
//! memory only, and it is shown again only after the password (criterion 2). The log names the network, never the
//! address or the key.

use super::tests::{ALCHEMY, Asked, KEY, check, draft};
use super::{CheckedSource, SourceError, SourceMode, list_with, load_keys, reveal_with, save_with};
use crate::commands::net::{SourceKeys, resolve_sources_with};
use crate::commands::test_fixture::{Fixture, PASSWORD, opened};
use crate::db::{ActivityLog, ChainSources, Database};

fn database(vault: &Fixture) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("opens")
}

fn ethereum_rpc(vault: &Fixture, keys: &SourceKeys) -> String {
    resolve_sources_with(Some(&database(vault)), keys)
        .into_iter()
        .find(|s| s.name == "Ethereum")
        .expect("listed")
        .rpc_url
}

fn save(vault: &Fixture, keys: &SourceKeys, draft: super::SourceDraft) {
    let slot = CheckedSource::default();
    check(vault, &Asked::answering(true), &slot, keys, draft).expect("answers");
    vault
        .call(|v| Ok(save_with(v, &slot, keys)))
        .0
        .expect("calls")
        .expect("saves");
    assert!(!slot.holds());
}

fn log(vault: &Fixture) -> String {
    ActivityLog::new(database(vault))
        .recent(50)
        .expect("reads")
        .iter()
        .map(|entry| format!("{}/{} {}", entry.category, entry.action, entry.details))
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn saving_an_own_rpc_and_key_changes_the_source_of_the_network_and_default_brings_back_the_public_one()
 {
    let vault = opened();
    let keys = SourceKeys::default();
    let public = ethereum_rpc(&vault, &keys);
    save(&vault, &keys, draft("evm:1", Some(ALCHEMY), Some(KEY)));
    assert_eq!(ethereum_rpc(&vault, &keys), format!("{ALCHEMY}/{KEY}"));
    let row = vault
        .call(|v| Ok(list_with(v)))
        .0
        .expect("calls")
        .expect("lists")
        .remove(0);
    assert_eq!(
        (
            row.mode,
            row.rpc_url.as_deref(),
            row.service.as_deref(),
            row.key_set
        ),
        (SourceMode::Custom, Some(ALCHEMY), Some("Alchemy"), true)
    );
    // A new key replaces the record of the old one.
    save(
        &vault,
        &keys,
        draft("evm:1", Some(ALCHEMY), Some("fictional-alchemy-key-0043")),
    );
    assert_eq!(
        ethereum_rpc(&vault, &keys),
        format!("{ALCHEMY}/fictional-alchemy-key-0043")
    );
    save(&vault, &keys, draft("evm:1", None, None));
    assert_eq!(ethereum_rpc(&vault, &keys), public);
    assert!(
        ChainSources::new(database(&vault))
            .list()
            .expect("lists")
            .is_empty()
    );
    let secrets: i64 = database(&vault)
        .with(|conn| Ok(conn.query_row("SELECT count(*) FROM secrets", [], |r| r.get(0))?))
        .expect("counts");
    assert_eq!(secrets, 0, "no key record is left behind");
    let log = log(&vault);
    assert!(log.contains("settings/source_save network=evm:1; key=yes"));
    assert!(log.contains("settings/source_reset network=evm:1; key=no"));
    assert!(!log.contains("alchemy") && !log.contains("fictional-alchemy-key"));
}

#[test]
fn the_kept_keys_come_back_into_memory_on_unlock() {
    let vault = opened();
    save(
        &vault,
        &SourceKeys::default(),
        draft("evm:1", Some(ALCHEMY), Some(KEY)),
    );
    let keys = SourceKeys::default();
    assert_eq!(ethereum_rpc(&vault, &keys), ALCHEMY);
    vault
        .call(|v| Ok(load_keys(v, &keys)))
        .0
        .expect("calls")
        .expect("loads");
    assert_eq!(ethereum_rpc(&vault, &keys), format!("{ALCHEMY}/{KEY}"));
}

#[test]
fn the_key_is_shown_only_after_the_password_and_every_try_is_logged() {
    let vault = opened();
    let keys = SourceKeys::default();
    save(&vault, &keys, draft("evm:1", Some(ALCHEMY), Some(KEY)));
    let wrong = vault
        .call(|v| Ok(reveal_with(v, "evm:1", "fictional-wrong-9999".to_owned())))
        .0
        .expect("calls");
    assert_eq!(wrong.map(|_| ()), Err(SourceError::WrongPassword));
    let shown = vault
        .call(|v| Ok(reveal_with(v, "evm:1", PASSWORD.to_owned())))
        .0
        .expect("calls")
        .expect("shows");
    assert_eq!((shown.value.as_str(), shown.hide_after_ms), (KEY, 20_000));
    let none = vault
        .call(|v| Ok(reveal_with(v, "ton", PASSWORD.to_owned())))
        .0
        .expect("calls");
    assert_eq!(none.map(|_| ()), Err(SourceError::NoKey));
    let log = log(&vault);
    assert!(log.contains("settings/reveal_denied network=evm:1"));
    assert!(log.contains("settings/reveal_key network=evm:1"));
}

#[test]
fn save_without_a_checked_source_is_refused() {
    let vault = opened();
    let result = vault
        .call(|v| {
            Ok(save_with(
                v,
                &CheckedSource::default(),
                &SourceKeys::default(),
            ))
        })
        .0
        .expect("calls");
    assert_eq!(result, Err(SourceError::NothingChecked));
}
