//! N01 criteria 1 and 3 (ADR 0036) with the real sidecar from source and a local node: the address the core
//! stores equals the address viem computes from the public key alone; an own network is added after its RPC
//! confirms the chain id, and the balance of a stored wallet is read there. No public network.

mod common;

use common::Scratch;
use common::evm::{
    BALANCE_WEI, CHAIN_ID, LocalNode, dead_url, node_of, opened_vault, sidecar_address,
    tapped_sidecar,
};
use obsyd_core::commands::{
    BalanceRequest, ChainError, ChainKey, GenerateWallets, NewEvmNetwork, add_chain_with,
    generate_with, import_evm_lines_with, list_chains_with, native_balance_with,
};
use obsyd_core::db::Wallets;
use serde_json::Value;

fn vector_lines() -> Vec<String> {
    let vectors: Value = serde_json::from_str(include_str!("../src/signer/evm/vectors.json"))
        .expect("vectors parse");
    vectors["keyaddr"]
        .as_array()
        .expect("pairs")
        .iter()
        .map(|pair| pair["key"].as_str().expect("key").to_owned())
        .collect()
}

fn network(chain_id: u64, rpc_url: &str) -> NewEvmNetwork {
    NewEvmNetwork {
        label: "Fictional Local".to_owned(),
        chain_id,
        rpc_url: rpc_url.to_owned(),
        symbol: "FICT".to_owned(),
    }
}

#[test]
fn the_sidecar_computes_from_the_public_key_the_same_address_the_core_stored() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, _) = tapped_sidecar();
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 3,
    };
    vault
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("generates");
    let lines = vector_lines();
    let lines: Vec<&str> = lines.iter().map(String::as_str).collect();
    let report = vault
        .call(|v| Ok(import_evm_lines_with(v, &lines)))
        .0
        .expect("runs")
        .expect("imports");
    assert_eq!(report.accepted.len(), 2);
    let (wallets, _) = vault.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let wallets = wallets.expect("runs").expect("lists");
    assert_eq!(wallets.len(), 5);
    for wallet in wallets {
        let public = vault
            .call(|v| v.evm_public_key(wallet.secret_id))
            .0
            .expect("reads");
        assert_eq!(sidecar_address(&sidecar, &public.to_hex()), wallet.address);
    }
}

#[test]
fn an_own_network_is_checked_at_its_rpc_and_gives_the_balance_of_a_wallet() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, _) = tapped_sidecar();
    let local = LocalNode::start();
    let node = node_of(&sidecar);
    let wrong = add_chain_with(&vault, &node, network(1, &local.url)).0;
    assert_eq!(
        wrong,
        Err(ChainError::ChainIdMismatch { reported: CHAIN_ID })
    );
    let dead = add_chain_with(&vault, &node, network(CHAIN_ID, &dead_url())).0;
    assert_eq!(dead, Err(ChainError::NetworkUnavailable));
    let added = add_chain_with(&vault, &node, network(CHAIN_ID, &local.url))
        .0
        .expect("adds");
    assert_eq!(list_chains_with(&vault).0, Ok(vec![added]));

    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let wallet = vault
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("generates")
        .remove(0);
    let ask = BalanceRequest {
        chain_id: CHAIN_ID,
        wallet_id: wallet.id,
    };
    let balance = native_balance_with(&vault, &node, ask).0.expect("reads");
    assert_eq!(
        (balance.amount_raw.as_str(), balance.decimals),
        (BALANCE_WEI, 18)
    );
    let address = wallet.address.to_lowercase();
    let asked = local.requests();
    assert!(
        asked
            .iter()
            .any(|body| body.contains("eth_getBalance") && body.to_lowercase().contains(&address))
    );
}
