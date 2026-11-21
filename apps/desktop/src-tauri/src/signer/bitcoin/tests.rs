//! Bitcoin addresses against public vectors (N03, ADR 0054): BIP-84 keys give their P2WPKH addresses, BIP-173
//! addresses are read only when they are mainnet P2WPKH. The vault makes the key hash, this module the address.

use serde_json::Value;

use super::*;
use crate::vault::BitcoinKey;

fn vectors() -> Value {
    serde_json::from_str(include_str!("vectors.json")).expect("vectors parse")
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[test]
fn bip84_keys_give_their_addresses() {
    for vector in vectors()["bip84"].as_array().expect("vectors") {
        let key = BitcoinKey::parse_wif(vector["wif"].as_str().expect("wif")).expect("valid");
        let address = BitcoinAddress::from_key_hash(&key.key_hash());
        let written = vector["address"].as_str().expect("address");
        assert_eq!(address.to_string(), written);
        assert_eq!(BitcoinAddress::parse(written), Ok(address));
    }
}

#[test]
fn only_a_mainnet_p2wpkh_address_of_bip173_is_read() {
    let valid = vectors()["bip173Valid"]
        .as_array()
        .expect("vectors")
        .clone();
    let read: Vec<(String, String)> = valid
        .iter()
        .filter_map(|vector| {
            let written = vector["address"].as_str().expect("address");
            let address = BitcoinAddress::parse(written).ok()?;
            Some((address.to_string(), hex(address.program())))
        })
        .collect();
    assert_eq!(
        read,
        vec![(
            "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4".to_owned(),
            "751e76e8199196d454941c45d1b3a323f1433bd6".to_owned()
        )]
    );
    let script = valid[0]["script"].as_str().expect("script");
    assert_eq!(&script[4..], read[0].1);
}

#[test]
fn every_invalid_bip173_address_is_refused() {
    let invalid = vectors()["bip173Invalid"]
        .as_array()
        .expect("vectors")
        .clone();
    assert_eq!(invalid.len(), 10);
    for written in invalid {
        let written = written.as_str().expect("address");
        assert!(BitcoinAddress::parse(written).is_err(), "{written}");
    }
}

#[test]
fn a_testnet_or_another_witness_program_is_refused_as_another_kind() {
    let testnet = "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx";
    assert_eq!(BitcoinAddress::parse(testnet), Err(AddressRefusal::Kind));
    let p2wsh = "bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3";
    assert_eq!(BitcoinAddress::parse(p2wsh), Err(AddressRefusal::Kind));
    assert_eq!(
        BitcoinAddress::parse("not an address"),
        Err(AddressRefusal::Format)
    );
}
