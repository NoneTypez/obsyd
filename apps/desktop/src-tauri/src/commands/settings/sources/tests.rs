//! The own source of a network (S02): what the screen lists, what a check asks, and what it refuses before asking.

use std::sync::Mutex;

use super::{
    CheckedSource, SourceDraft, SourceError, SourceMode, check_with, list_with, save_with,
};
use crate::commands::net::{Source, SourceKeys};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{EvmChains, NewEvmChain};

// check:secrets-allow: fictional values of the tests, never a real key
pub(super) const KEY: &str = "fictional-alchemy-key-0042";
pub(super) const ALCHEMY: &str = "https://eth-mainnet.g.alchemy.com/v2";

/// Remembers every address it was asked and answers as told.
pub(super) struct Asked {
    pub answer: bool,
    pub urls: Mutex<Vec<String>>,
}

impl Asked {
    pub fn answering(answer: bool) -> Self {
        Self {
            answer,
            urls: Mutex::new(Vec::new()),
        }
    }

    pub fn ask(&self, source: &Source) -> bool {
        self.urls.lock().expect("lock").push(source.rpc_url.clone());
        self.answer
    }

    pub fn urls(&self) -> Vec<String> {
        self.urls.lock().expect("lock").clone()
    }
}

pub(super) fn draft(network: &str, url: Option<&str>, key: Option<&str>) -> SourceDraft {
    SourceDraft {
        network: network.to_owned(),
        mode: if url.is_some() {
            SourceMode::Custom
        } else {
            SourceMode::Default
        },
        rpc_url: url.map(str::to_owned),
        api_key: key.map(str::to_owned),
    }
}

pub(super) fn check(
    vault: &Fixture,
    asked: &Asked,
    slot: &CheckedSource,
    keys: &SourceKeys,
    draft: SourceDraft,
) -> Result<u32, SourceError> {
    check_with(vault, &|s| asked.ask(s), slot, keys, draft)
        .0
        .map(|c| c.reply_ms)
}

#[test]
fn every_network_is_listed_on_its_public_source_until_one_is_set() {
    let vault = opened();
    let rows = vault
        .call(|v| Ok(list_with(v)))
        .0
        .expect("calls")
        .expect("lists");
    assert_eq!(rows.len(), 10);
    assert_eq!(rows[0].network, "evm:1");
    assert!(
        rows.iter()
            .all(|r| r.mode == SourceMode::Default && r.rpc_url.is_none() && !r.key_set)
    );
    assert_eq!(
        rows.iter().map(|r| r.name.as_str()).collect::<Vec<_>>()[5..],
        ["Bitcoin", "Solana", "Cosmos Hub", "TON", "Sui"]
    );
}

#[test]
fn a_check_asks_the_draft_address_with_the_new_key_and_keeps_the_source_that_answered() {
    let vault = opened();
    let asked = Asked::answering(true);
    let slot = CheckedSource::default();
    check(
        &vault,
        &asked,
        &slot,
        &SourceKeys::default(),
        draft("evm:1", Some(ALCHEMY), Some(KEY)),
    )
    .expect("answers");
    assert_eq!(asked.urls(), [format!("{ALCHEMY}/{KEY}")]);
    assert!(slot.holds());
}

#[test]
fn a_source_that_does_not_answer_is_not_kept() {
    let vault = opened();
    let slot = CheckedSource::default();
    let result = check(
        &vault,
        &Asked::answering(false),
        &slot,
        &SourceKeys::default(),
        draft("solana", Some("https://rpc.example.org/"), None),
    );
    assert_eq!(result, Err(SourceError::NoAnswer));
    assert!(!slot.holds());
}

#[test]
fn a_draft_is_refused_before_anything_is_asked() {
    let vault = opened();
    let asked = Asked::answering(true);
    let slot = CheckedSource::default();
    let keys = SourceKeys::default();
    let refused = |d| check(&vault, &asked, &slot, &keys, d);
    assert_eq!(
        refused(draft("evm:1", Some("ftp://x.example"), None)),
        Err(SourceError::BadUrl)
    );
    assert_eq!(
        refused(draft("evm:1", Some("https://rpc.example.org"), Some(KEY))),
        Err(SourceError::KeyNoPlace)
    );
    assert_eq!(
        refused(draft("evm:1", Some(ALCHEMY), Some("a/b"))),
        Err(SourceError::KeyInvalid)
    );
    assert_eq!(
        refused(draft("evm:1", Some("https://rpc.example.org/{key}"), None)),
        Err(SourceError::NoKey)
    );
    assert_eq!(
        refused(draft("evm:999", Some("https://rpc.example.org"), None)),
        Err(SourceError::UnknownNetwork)
    );
    assert!(asked.urls().is_empty());
}

#[test]
fn default_asks_the_public_source_or_the_address_an_own_network_was_added_with() {
    let vault = opened();
    let database = vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("opens");
    EvmChains::new(database.clone())
        .insert(NewEvmChain {
            label: "Fictional L2".to_owned(),
            chain_id: 777_001,
            rpc_url: "http://127.0.0.1:9545/".to_owned(),
            symbol: "ETH".to_owned(),
        })
        .expect("adds");
    let asked = Asked::answering(true);
    let slot = CheckedSource::default();
    let keys = SourceKeys::default();
    check(&vault, &asked, &slot, &keys, draft("ton", None, None)).expect("answers");
    check(
        &vault,
        &asked,
        &slot,
        &keys,
        draft("evm:777001", None, None),
    )
    .expect("answers");
    assert_eq!(
        asked.urls(),
        ["https://toncenter.com/api/v3", "http://127.0.0.1:9545/"]
    );
    let rows = vault
        .call(|v| Ok(list_with(v)))
        .0
        .expect("calls")
        .expect("lists");
    let own = rows
        .iter()
        .find(|r| r.network == "evm:777001")
        .expect("listed");
    assert_eq!(
        (own.own_chain_id, own.mode),
        (Some(777_001), SourceMode::Custom)
    );
}

#[test]
fn keeping_the_stored_key_asks_with_it_without_the_window_sending_it() {
    let vault = opened();
    let asked = Asked::answering(true);
    let slot = CheckedSource::default();
    let keys = SourceKeys::default();
    check(
        &vault,
        &asked,
        &slot,
        &keys,
        draft("evm:1", Some(ALCHEMY), Some(KEY)),
    )
    .expect("answers");
    vault
        .call(|v| Ok(save_with(v, &slot, &keys)))
        .0
        .expect("calls")
        .expect("saves");
    check(
        &vault,
        &asked,
        &slot,
        &keys,
        draft("evm:1", Some(ALCHEMY), None),
    )
    .expect("answers");
    assert_eq!(asked.urls()[1], format!("{ALCHEMY}/{KEY}"));
}
