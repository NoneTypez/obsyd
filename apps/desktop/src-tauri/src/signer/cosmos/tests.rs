//! Cosmos addresses against vectors of a public test mnemonic (N06, ADR 0057): each key gives its account address;
//! only a classic-bech32 `cosmos` address of 20 bytes is read. The vault makes the key hash, this module the address.

use bech32::{Bech32, Bech32m, Hrp};
use serde_json::Value;

use super::*;
use crate::vault::CosmosKey;

fn vectors() -> Vec<Value> {
    let all: Value = serde_json::from_str(include_str!("vectors.json")).expect("vectors parse");
    all["accounts"].as_array().expect("vectors").clone()
}

fn written(vector: &Value) -> String {
    vector["address"].as_str().expect("address").to_owned()
}

fn encode<Ck: bech32::Checksum>(hrp: &str, data: &[u8]) -> String {
    bech32::encode::<Ck>(Hrp::parse(hrp).expect("hrp"), data).expect("encodes")
}

#[test]
fn the_mnemonic_keys_give_their_addresses() {
    for vector in vectors() {
        let line = format!("cosmos:{}", vector["key"].as_str().expect("key"));
        let key = CosmosKey::parse(&line).expect("valid");
        let address = CosmosAddress::from_key_hash(&key.key_hash());
        assert_eq!(address.to_string(), written(&vector));
        assert_eq!(CosmosAddress::parse(&written(&vector)), Ok(address));
    }
}

#[test]
fn an_address_is_read_in_either_single_case_and_written_in_lower_case() {
    let text = written(&vectors()[0]);
    let upper = CosmosAddress::parse(&text.to_uppercase()).expect("valid");
    assert_eq!(upper.to_string(), text);
    assert_eq!(
        CosmosAddress::parse(&format!(" {text} ")).map(|a| a.to_string()),
        Ok(text)
    );
}

#[test]
fn a_broken_address_is_a_format_refusal() {
    let text = written(&vectors()[1]);
    let mut mixed = text.clone();
    mixed.replace_range(7..8, &text[7..8].to_uppercase());
    let last = if text.ends_with('q') { "p" } else { "q" };
    let typo = format!("{}{last}", &text[..text.len() - 1]);
    let program = CosmosAddress::parse(&text)
        .expect("valid")
        .account()
        .to_vec();
    for broken in [
        mixed,
        typo,
        encode::<Bech32m>("cosmos", &program),
        String::new(),
        "cosmos1".to_owned(),
        "not an address".to_owned(),
    ] {
        assert_eq!(
            CosmosAddress::parse(&broken),
            Err(AddressRefusal::Format),
            "{broken}"
        );
    }
}

#[test]
fn another_prefix_or_length_is_another_kind() {
    let program = CosmosAddress::parse(&written(&vectors()[2]))
        .expect("valid")
        .account()
        .to_vec();
    for other in [
        encode::<Bech32>("cosmosvaloper", &program),
        encode::<Bech32>("osmo", &program),
        encode::<Bech32>("cosmos", &[7u8; 32]),
        encode::<Bech32>("cosmos", &program[..19]),
    ] {
        assert_eq!(
            CosmosAddress::parse(&other),
            Err(AddressRefusal::Kind),
            "{other}"
        );
    }
}
