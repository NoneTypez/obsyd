//! Own RPC of a network (X02, ADR 0037): the first row of a `chain_key` replaces the public source; other networks
//! keep theirs.

use super::test_support::memory_database;
use super::{ChainSources, OwnSource};

#[test]
fn the_first_own_rpc_of_a_network_is_its_source() {
    let sources = ChainSources::new(memory_database());
    assert_eq!(sources.for_chain("evm").expect("reads"), None);
    sources
        .insert("evm", "http://127.0.0.1:8545/first")
        .expect("adds");
    sources
        .insert("evm", "http://127.0.0.1:8545/second")
        .expect("adds");
    sources
        .insert("solana", "http://127.0.0.1:8899/")
        .expect("adds");
    assert_eq!(
        sources.for_chain("evm").expect("reads").as_deref(),
        Some("http://127.0.0.1:8545/first")
    );
    assert_eq!(sources.for_chain("ton").expect("reads"), None);
}

use super::test_support::add_secret;

#[test]
fn setting_an_own_source_replaces_every_row_of_the_network_and_returns_their_keys() {
    let database = memory_database();
    let sources = ChainSources::new(database.clone());
    let first = add_secret(&database);
    sources
        .insert("evm:1", "http://127.0.0.1:8545/old")
        .expect("adds");
    let dropped = sources
        .set("evm:1", "http://127.0.0.1:8545/a", Some(first))
        .expect("sets");
    assert_eq!(dropped, Vec::new());
    let second = add_secret(&database);
    let dropped = sources
        .set("evm:1", "http://127.0.0.1:8545/b", Some(second))
        .expect("sets again");
    assert_eq!(dropped, vec![first]);
    assert_eq!(
        sources.list().expect("lists"),
        vec![OwnSource {
            chain_key: "evm:1".to_owned(),
            rpc_url: "http://127.0.0.1:8545/b".to_owned(),
            secret_id: Some(second),
        }]
    );
}

#[test]
fn clearing_a_network_drops_its_rows_and_gives_back_their_keys() {
    let database = memory_database();
    let sources = ChainSources::new(database.clone());
    let key = add_secret(&database);
    sources
        .set("ton", "http://127.0.0.1:9/", Some(key))
        .expect("sets");
    sources
        .set("sui", "http://127.0.0.1:8/", None)
        .expect("sets");
    assert_eq!(sources.clear("ton").expect("clears"), vec![key]);
    assert_eq!(sources.clear("ton").expect("clears"), Vec::new());
    assert_eq!(sources.for_chain("ton").expect("reads"), None);
    assert_eq!(sources.list().expect("lists").len(), 1);
}
