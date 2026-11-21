//! Solana addresses against the RFC 8032 vectors (N04, ADR 0055).

use serde_json::Value;

use super::*;
use crate::vault::SolanaKey;

fn vectors() -> Vec<Value> {
    let file: Value = serde_json::from_str(include_str!("vectors.json")).expect("vectors parse");
    file["rfc8032"].as_array().expect("list").clone()
}

#[test]
fn the_address_of_each_rfc8032_key_is_the_base58_of_its_public_key() {
    let list = vectors();
    assert_eq!(list.len(), 4);
    for vector in list {
        let key = SolanaKey::parse(vector["keypair"].as_str().expect("keypair")).expect("valid");
        let address = SolanaAddress::from_public_key(&key.public_key());
        assert_eq!(
            address.to_string(),
            vector["address"].as_str().expect("address")
        );
    }
}

#[test]
fn an_address_reads_back_and_refuses_other_text() {
    for vector in vectors() {
        let text = vector["address"].as_str().expect("address");
        let address = SolanaAddress::parse(text).expect("an address");
        assert_eq!(address.to_string(), text);
    }
    let first = vectors()[0]["address"]
        .as_str()
        .expect("address")
        .to_owned();
    let too_long = format!("{first}2");
    for text in [
        "",
        "0OIl",
        &first[..20],
        &too_long,
        "11111111111111111111111111111111111111111111111",
    ] {
        assert_eq!(
            SolanaAddress::parse(text),
            Err(AddressRefusal::Format),
            "{text}"
        );
    }
    assert_eq!(
        SolanaAddress::parse("11111111111111111111111111111111")
            .expect("the system program is 32 zero bytes")
            .bytes(),
        &[0u8; 32]
    );
}
