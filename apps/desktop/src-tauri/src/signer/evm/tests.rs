//! EVM addresses against public vectors (N01, ADR 0036): key → public key → address from `ethereum/tests`,
//! checksums from ERC-55. The vault makes the public key, this module the address.

use serde_json::Value;

use super::*;
use crate::vault::EvmKey;

fn vectors() -> Value {
    serde_json::from_str(include_str!("vectors.json")).expect("vectors parse")
}

fn strings(name: &str) -> Vec<String> {
    vectors()[name]
        .as_array()
        .expect("a list")
        .iter()
        .map(|value| value.as_str().expect("text").to_owned())
        .collect()
}

#[test]
fn private_keys_of_ethereum_tests_give_their_addresses() {
    let pairs = vectors()["keyaddr"].as_array().expect("pairs").clone();
    assert_eq!(pairs.len(), 2);
    for pair in pairs {
        let key = EvmKey::parse(pair["key"].as_str().expect("key")).expect("valid key");
        let address = EvmAddress::from_public_key(&key.public_key());
        let expected = format!("0x{}", pair["addr"].as_str().expect("addr"));
        assert_eq!(address.to_string().to_lowercase(), expected);
        assert_eq!(EvmAddress::parse(&expected), Ok(address));
    }
}

#[test]
fn every_erc55_address_is_shown_exactly_as_the_standard_writes_it() {
    let addresses = strings("erc55");
    assert_eq!(addresses.len(), 8);
    for written in addresses {
        let lower = written.to_lowercase();
        let upper = format!("0x{}", written[2..].to_uppercase());
        for input in [written.as_str(), lower.as_str(), upper.as_str()] {
            let parsed = EvmAddress::parse(input).expect("accepted");
            assert_eq!(parsed.to_string(), written, "{input}");
        }
    }
}

#[test]
fn mixed_case_with_a_wrong_checksum_is_refused() {
    for written in strings("erc55") {
        let body = &written[2..];
        if body == body.to_lowercase() || body == body.to_uppercase() {
            continue;
        }
        let at = body
            .find(|c: char| c.is_ascii_alphabetic())
            .expect("a letter");
        let mut broken: Vec<char> = body.chars().collect();
        broken[at] = if broken[at].is_ascii_uppercase() {
            broken[at].to_ascii_lowercase()
        } else {
            broken[at].to_ascii_uppercase()
        };
        let input = format!("0x{}", broken.into_iter().collect::<String>());
        assert_eq!(
            EvmAddress::parse(&input),
            Err(AddressRefusal::Checksum),
            "{input}"
        );
    }
}

#[test]
fn text_that_is_not_0x_and_40_hex_digits_is_refused() {
    let good = "5aaeb6053f3e94c9b9a09f33669435e7ef1beaed";
    let without_prefix = good.to_owned();
    let short = format!("0x{}", &good[1..]);
    let long = format!("0x{good}0");
    let not_hex = format!("0x{}z", &good[1..]);
    for input in ["", "0x", &without_prefix, &short, &long, &not_hex] {
        assert_eq!(
            EvmAddress::parse(input),
            Err(AddressRefusal::Format),
            "{input:?}"
        );
    }
    assert!(EvmAddress::parse(&format!("  0x{good} ")).is_ok());
}

#[test]
fn equal_addresses_in_different_case_are_one_address() {
    let lower = EvmAddress::parse("0xfb6916095ca1df60bb79ce92ce3ea74c37c5d359").expect("ok");
    let mixed = EvmAddress::parse("0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359").expect("ok");
    assert_eq!(lower, mixed);
    assert_eq!(CHAIN_KEY, "evm");
}
