//! Key lines of the networks that came after W04 (TON in N05, Cosmos in N06, Sui in N07) through the same file import. The keys are
//! public test vectors (RFC 8032, a public test mnemonic); nothing here belongs to anybody.

use serde_json::Value;

use super::super::super::LineRefusal;
use super::tests::{import, refused};
use crate::commands::test_fixture::opened;
use crate::db::Wallets;

fn ton_vector(index: usize, name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../../../signer/ton/vectors.json")).expect("parse");
    vectors["rfc8032"][index][name]
        .as_str()
        .expect(name)
        .to_owned()
}

#[test]
fn a_ton_secret_key_line_becomes_a_wallet_with_its_w5r1_address() {
    let fixture = opened();
    let mixed = format!("{}{}", ton_vector(0, "secret"), ton_vector(1, "public"));
    let text = [
        ton_vector(0, "secretKey"),
        ton_vector(0, "secretKey").to_uppercase(),
        mixed,
        ton_vector(1, "secretKey"),
    ]
    .join("\n");
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 2);
    assert_eq!(
        summary.refused,
        [
            refused(2, LineRefusal::Duplicate),
            refused(3, LineRefusal::Format)
        ]
    );
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let mut wallets: Vec<(String, String)> = rows
        .expect("runs")
        .expect("lists")
        .into_iter()
        .map(|w| (w.chain_key, w.address))
        .collect();
    wallets.sort();
    let mut expected = vec![
        ("ton".to_owned(), ton_vector(0, "address")),
        ("ton".to_owned(), ton_vector(1, "address")),
    ];
    expected.sort();
    assert_eq!(wallets, expected);
}

fn cosmos_vector(index: usize, name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../../../signer/cosmos/vectors.json")).expect("parse");
    vectors["accounts"][index][name]
        .as_str()
        .expect(name)
        .to_owned()
}

#[test]
fn a_cosmos_line_becomes_a_wallet_with_its_account_address_and_bare_hex_stays_evm() {
    let fixture = opened();
    let key = cosmos_vector(0, "key");
    let text = [
        format!("cosmos:{key}"),
        format!("cosmos:0x{}", key.to_uppercase()),
        format!("cosmos:{:064x}", 0),
        format!("cosmos:{}", cosmos_vector(1, "key")),
        key.clone(),
    ]
    .join("\n");
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 3);
    assert_eq!(
        summary.refused,
        [
            refused(2, LineRefusal::Duplicate),
            refused(3, LineRefusal::Format)
        ]
    );
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let mut cosmos: Vec<String> = rows
        .expect("runs")
        .expect("lists")
        .into_iter()
        .filter(|w| w.chain_key != "evm")
        .map(|w| format!("{} {}", w.chain_key, w.address))
        .collect();
    cosmos.sort();
    let mut expected = vec![
        format!("cosmos {}", cosmos_vector(0, "address")),
        format!("cosmos {}", cosmos_vector(1, "address")),
    ];
    expected.sort();
    assert_eq!(cosmos, expected);
}

fn vector(network: &str, list: &str, index: usize, name: &str) -> String {
    let text = match network {
        "evm" => include_str!("../../../signer/evm/vectors.json"),
        "solana" => include_str!("../../../signer/solana/vectors.json"),
        "sui" => include_str!("../../../signer/sui/vectors.json"),
        _ => panic!("no vectors for {network}"),
    };
    let vectors: Value = serde_json::from_str(text).expect("parse");
    vectors[list][index][name].as_str().expect(name).to_owned()
}

#[test]
fn a_sui_line_becomes_a_wallet_in_either_form_and_another_scheme_is_unsupported() {
    let fixture = opened();
    let vectors: Value =
        serde_json::from_str(include_str!("../../../signer/sui/vectors.json")).expect("parse");
    let secp256k1 = vectors["otherSchemes"]["secp256k1"].as_str().expect("key");
    let first = vector("sui", "rfc8032", 0, "suiprivkey");
    let broken = format!("{}q", &first[..first.len() - 1]);
    let text = [
        first.clone(),
        vector("sui", "rfc8032", 0, "base64"),
        first.to_uppercase(),
        secp256k1.to_owned(),
        broken,
        vector("sui", "rfc8032", 1, "base64"),
    ]
    .join("\n");
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 2);
    assert_eq!(
        summary.refused,
        [
            refused(2, LineRefusal::Duplicate),
            refused(3, LineRefusal::Duplicate),
            refused(4, LineRefusal::Unsupported),
            refused(5, LineRefusal::Format),
        ]
    );
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let mut sui: Vec<String> = rows
        .expect("runs")
        .expect("lists")
        .into_iter()
        .map(|w| format!("{} {}", w.chain_key, w.address))
        .collect();
    sui.sort();
    let mut expected = vec![
        format!("sui {}", vector("sui", "rfc8032", 0, "address")),
        format!("sui {}", vector("sui", "rfc8032", 1, "address")),
    ];
    expected.sort();
    assert_eq!(sui, expected);
}

/// Criterion 1 of W04: a file with a key of each of the six networks and blank lines between them is imported
/// whole, each key into its own network.
#[test]
fn a_file_with_a_key_of_each_of_the_six_networks_is_imported_whole() {
    let fixture = opened();
    let text = [
        String::new(),
        format!("0x{}", vector("evm", "keyaddr", 0, "key")),
        "KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn".to_owned(),
        "   ".to_owned(),
        vector("solana", "rfc8032", 0, "keypair"),
        format!("cosmos:{}", cosmos_vector(0, "key")),
        String::new(),
        ton_vector(0, "secretKey"),
        vector("sui", "rfc8032", 0, "suiprivkey"),
        String::new(),
    ]
    .join("\r\n");
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 6);
    assert_eq!(summary.refused, []);
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let mut networks: Vec<String> = rows
        .expect("runs")
        .expect("lists")
        .into_iter()
        .map(|w| w.chain_key)
        .collect();
    networks.sort();
    assert_eq!(
        networks,
        ["bitcoin", "cosmos", "evm", "solana", "sui", "ton"]
    );
}
