//! TON addresses against the RFC 8032 vectors (N05, ADR 0056): the W5R1 wallet of each key, in both user-friendly
//! forms and the raw form the API speaks.

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::Value;

use super::*;
use crate::vault::TonKey;

fn vectors() -> Vec<Value> {
    let file: Value = serde_json::from_str(include_str!("vectors.json")).expect("vectors parse");
    file["rfc8032"].as_array().expect("list").clone()
}

fn text(vector: &Value, name: &str) -> String {
    vector[name].as_str().expect(name).to_owned()
}

#[test]
fn the_wallet_of_each_rfc8032_key_has_the_address_of_the_vectors() {
    let list = vectors();
    assert_eq!(list.len(), 4);
    for vector in list {
        let key = TonKey::parse(&text(&vector, "secretKey")).expect("valid");
        let address = TonAddress::of_wallet(&key.public_key());
        assert_eq!(address.to_string(), text(&vector, "address"));
        assert_eq!(address.bounceable(), text(&vector, "bounceable"));
        assert_eq!(address.raw(), format!("0:{}", text(&vector, "account")));
    }
}

#[test]
fn every_form_reads_back_to_the_same_address() {
    for vector in vectors() {
        let wallet = TonAddress::parse(&text(&vector, "address")).expect("non-bounceable");
        let raw_upper = format!("0:{}", text(&vector, "account").to_uppercase());
        for form in [text(&vector, "bounceable"), raw_upper] {
            assert_eq!(TonAddress::parse(&form), Ok(wallet), "{form}");
        }
        assert_eq!(wallet.to_string(), text(&vector, "address"));
    }
}

#[test]
fn the_standard_base64_alphabet_is_read_too() {
    let vector = &vectors()[1];
    let standard = text(vector, "address").replace('-', "+").replace('_', "/");
    assert_eq!(
        TonAddress::parse(&standard).map(|a| a.to_string()),
        Ok(text(vector, "address"))
    );
}

#[test]
fn the_masterchain_keeps_its_workchain() {
    let raw = format!("-1:{}", "55".repeat(32));
    let address = TonAddress::parse(&raw).expect("masterchain");
    assert_eq!(address.raw(), raw);
    assert_eq!(TonAddress::parse(&address.bounceable()), Ok(address));
}

/// The 36 bytes of a user-friendly form with its tag replaced and the checksum written again.
fn retagged(address: &str, tag: u8) -> String {
    let mut bytes = URL_SAFE_NO_PAD.decode(address).expect("base64url");
    bytes[0] = tag;
    let sum = crc16(&bytes[..34]);
    bytes[34..].copy_from_slice(&sum.to_be_bytes());
    URL_SAFE_NO_PAD.encode(bytes)
}

#[test]
fn test_network_addresses_and_other_text_are_refused() {
    let address = text(&vectors()[0], "address");
    let testnet = retagged(&address, 0x51 | 0x80);
    let unknown_tag = retagged(&address, 0x12);
    let mut broken = address.clone().into_bytes();
    broken[10] = if broken[10] == b'A' { b'B' } else { b'A' };
    let broken = String::from_utf8(broken).expect("ascii");
    let account = text(&vectors()[0], "account");
    for form in [
        String::new(),
        "not an address".to_owned(),
        testnet,
        unknown_tag,
        broken,
        address[..47].to_owned(),
        format!("{address}A"),
        format!("0:{}", &account[..62]),
        format!("0:{}zz", &account[..62]),
        format!("2:{account}"),
        account.clone(),
    ] {
        assert_eq!(
            TonAddress::parse(&form),
            Err(AddressRefusal::Format),
            "{form}"
        );
    }
}

#[test]
fn the_checksum_is_crc16_xmodem() {
    assert_eq!(crc16(b"123456789"), 0x31C3);
}
