//! N01 criterion 2 (ADR 0036): an EVM private key does not leave the core. Wallets are generated and imported, the
//! sidecar is asked for addresses and a balance, an own network is added; then the keys are read back through
//! `reveal` (in this test only) and searched for, in every written form and as raw bytes, in the sidecar's
//! traffic and stderr, the answers of the commands, the vault events and `Debug`, the audit log and what the node
//! received. Import lines are the public vectors of ethereum/tests.

mod common;

use common::Scratch;
use common::evm::{
    CHAIN_ID, LocalNode, PASSWORD, node_of, opened_vault, sidecar_address, tapped_sidecar,
};
use obsyd_core::commands::{
    BalanceRequest, ChainKey, GenerateWallets, NewEvmNetwork, VaultHandle, add_chain_with,
    generate_with, import_evm_lines_with, list_chains_with, native_balance_with,
};
use obsyd_core::db::{ActivityLog, Wallets};
use obsyd_core::sidecar::Sidecar;
use obsyd_core::vault::{PasswordInput, SecretId};
use serde_json::Value;

/// Everything the run produced outside the vault, as text, plus the raw protocol bytes.
#[derive(Default)]
struct Haystack {
    text: Vec<String>,
    bytes: Vec<u8>,
}

impl Haystack {
    fn add(&mut self, what: String) {
        self.text.push(what);
    }
}

fn vector_lines() -> Vec<String> {
    let vectors: Value = serde_json::from_str(include_str!("../src/signer/evm/vectors.json"))
        .expect("vectors parse");
    vectors["keyaddr"]
        .as_array()
        .expect("pairs")
        .iter()
        .map(|pair| format!("0x{}", pair["key"].as_str().expect("key")))
        .collect()
}

/// Generates two wallets and imports the vector keys; keeps the answers and the vault events.
fn make_wallets(vault: &VaultHandle, seen: &mut Haystack) {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 2,
    };
    let (created, events) = vault.call(|v| Ok(generate_with(v, &request)));
    seen.add(serde_json::to_string(&created.expect("runs").expect("generates")).expect("json"));
    seen.add(format!("{events:?}"));
    let lines = vector_lines();
    let lines: Vec<&str> = lines.iter().map(String::as_str).collect();
    let (report, events) = vault.call(|v| Ok(import_evm_lines_with(v, &lines)));
    seen.add(serde_json::to_string(&report.expect("runs").expect("imports")).expect("json"));
    seen.add(format!("{events:?}"));
}

/// Uses the sidecar the way the application does: addresses, an own network, a balance.
fn use_the_sidecar(
    vault: &VaultHandle,
    sidecar: &Sidecar,
    ids: &[(String, SecretId)],
    seen: &mut Haystack,
) {
    let local = LocalNode::start();
    let node = node_of(sidecar);
    for (_, secret) in ids {
        let public = vault.call(|v| v.evm_public_key(*secret)).0.expect("reads");
        seen.add(sidecar_address(sidecar, &public.to_hex()));
    }
    let network = NewEvmNetwork {
        label: "Fictional Local".to_owned(),
        chain_id: CHAIN_ID,
        rpc_url: local.url.clone(),
        symbol: "FICT".to_owned(),
    };
    seen.add(serde_json::to_string(&add_chain_with(vault, &node, network).0).expect("json"));
    seen.add(serde_json::to_string(&list_chains_with(vault).0).expect("json"));
    let ask = BalanceRequest {
        chain_id: CHAIN_ID,
        wallet_id: ids[0].0.clone(),
    };
    seen.add(serde_json::to_string(&native_balance_with(vault, &node, ask).0).expect("json"));
    seen.text.extend(local.requests());
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[test]
fn no_evm_private_key_appears_anywhere_outside_the_vault() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, tap) = tapped_sidecar();
    let mut seen = Haystack::default();
    make_wallets(&vault, &mut seen);
    let (wallets, _) = vault.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let ids: Vec<(String, SecretId)> = wallets
        .expect("runs")
        .expect("lists")
        .into_iter()
        .map(|w| (w.id, w.secret_id))
        .collect();
    assert_eq!(ids.len(), 4);
    use_the_sidecar(&vault, &sidecar, &ids, &mut seen);
    let (log, _) = vault.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(100)));
    seen.add(format!("{:?}", log.expect("runs").expect("reads")));
    seen.add(vault.call(|v| Ok(format!("{v:?}"))).0.expect("formats"));
    seen.add(sidecar.stderr_tail().join("\n"));
    seen.bytes = tap.lock().expect("tap").clone();
    let traffic = String::from_utf8_lossy(&seen.bytes).into_owned();
    assert!(
        traffic.contains("evm.address") && traffic.contains("evm.balance"),
        "the tap saw the calls"
    );

    for (_, secret) in &ids {
        let revealed = vault
            .call(|v| v.reveal(*secret, &PasswordInput::new(PASSWORD.to_owned())))
            .0
            .expect("reveals");
        let key = revealed.value.expose();
        assert_eq!(key.len(), 32);
        let lower = hex(key);
        for form in [lower.clone(), lower.to_uppercase(), format!("0x{lower}")] {
            assert!(
                !traffic.contains(&form),
                "the key is in the sidecar traffic"
            );
            for (at, text) in seen.text.iter().enumerate() {
                assert!(
                    !text.to_lowercase().contains(&form.to_lowercase()),
                    "the key is in output {at}"
                );
            }
        }
        assert!(
            !common::contains(&seen.bytes, key),
            "the raw key is in the sidecar traffic"
        );
    }
}
