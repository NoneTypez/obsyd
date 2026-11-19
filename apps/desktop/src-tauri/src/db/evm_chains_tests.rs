//! Own EVM networks (N01, ADR 0036): stored, listed in the order they were added, found by chain id,
//! and one chain id cannot be added twice.

use super::test_support::memory_database;
use super::{DbError, EvmChains, NewEvmChain, Violation};

fn chain(label: &str, chain_id: u64) -> NewEvmChain {
    NewEvmChain {
        label: label.to_owned(),
        chain_id,
        rpc_url: format!("http://127.0.0.1:8545/{label}"),
        symbol: "FICT".to_owned(),
    }
}

#[test]
fn an_added_chain_is_listed_and_found_by_its_chain_id() {
    let chains = EvmChains::new(memory_database());
    let first = chains.insert(chain("Fictional One", 31_337)).expect("adds");
    chains
        .insert(chain("Fictional Two", 9_007_199_254_740_991))
        .expect("adds the largest id");
    let listed = chains.list().expect("lists");
    assert_eq!(
        listed.iter().map(|c| c.label.as_str()).collect::<Vec<_>>(),
        ["Fictional One", "Fictional Two"]
    );
    let found = chains.by_chain_id(31_337).expect("reads").expect("found");
    assert_eq!(found.id, first);
    assert_eq!(found.rpc_url, "http://127.0.0.1:8545/Fictional One");
    assert_eq!(found.symbol, "FICT");
    assert_eq!(listed[1].chain_id, 9_007_199_254_740_991);
    assert_eq!(chains.by_chain_id(1).expect("reads"), None);
}

#[test]
fn a_chain_id_is_taken_once() {
    let chains = EvmChains::new(memory_database());
    chains.insert(chain("Fictional One", 31_337)).expect("adds");
    assert_eq!(
        chains.insert(chain("Fictional Again", 31_337)),
        Err(DbError::Violation(Violation::ChainIdTaken))
    );
}

#[test]
fn a_chain_id_beyond_the_database_integer_is_refused_before_sql() {
    let chains = EvmChains::new(memory_database());
    assert_eq!(
        chains.insert(chain("Too Big", u64::MAX)),
        Err(DbError::Violation(Violation::Other))
    );
    assert_eq!(chains.by_chain_id(u64::MAX), Ok(None));
}
