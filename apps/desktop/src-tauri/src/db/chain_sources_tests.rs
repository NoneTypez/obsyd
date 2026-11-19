//! Own RPC of a network (X02, ADR 0037): the first row of a `chain_key` replaces the public source; other networks
//! keep theirs.

use super::ChainSources;
use super::test_support::memory_database;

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
