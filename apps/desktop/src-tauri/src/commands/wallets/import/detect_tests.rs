//! The forms of key lines (Q01, Q58). Every key here is made up: small numbers or counting bytes, nobody's key.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use super::super::super::LineRefusal;
use super::detect::{KeyShape, classify};

const BASE58: &[u8] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/// Base58 of the bytes, the textbook way (the test's own encoder, independent of the decoder under test).
fn base58(bytes: &[u8]) -> String {
    let mut digits: Vec<u8> = Vec::new();
    for &byte in bytes {
        let mut carry = u32::from(byte);
        for digit in &mut digits {
            carry += u32::from(*digit) << 8;
            *digit = (carry % 58) as u8;
            carry /= 58;
        }
        while carry > 0 {
            digits.push((carry % 58) as u8);
            carry /= 58;
        }
    }
    let zeros = bytes.iter().take_while(|b| **b == 0).count();
    let mut text = "1".repeat(zeros);
    text.extend(digits.iter().rev().map(|d| BASE58[*d as usize] as char));
    text
}

fn wif(version: u8, compressed: bool) -> String {
    let mut payload = vec![version];
    payload.extend([7u8; 32]);
    if compressed {
        payload.push(1);
    }
    // The form only: the checksum is the vault's to check (N03), so any four bytes do here.
    payload.extend([9u8; 4]);
    base58(&payload)
}

fn counting(count: u8) -> Vec<u8> {
    (1..=count).collect()
}

#[test]
fn sixty_four_hex_with_or_without_0x_is_evm() {
    let key = format!("{:064x}", 1);
    assert_eq!(classify(&key), Ok(KeyShape::Evm));
    assert_eq!(classify(&format!("0x{key}")), Ok(KeyShape::Evm));
    assert_eq!(classify(&key.replace('0', "A")), Ok(KeyShape::Evm));
}

#[test]
fn wif_is_bitcoin_on_mainnet_and_testnet_compressed_or_not() {
    // Public vectors: the private key 1, uncompressed and compressed (Bitcoin wiki).
    assert_eq!(
        classify("5HpHagT65TZzG1PH3CSu63k8DbpvD8s5ip4nEB3kEsreAnchuDf"),
        Ok(KeyShape::Bitcoin)
    );
    assert_eq!(
        classify("KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn"),
        Ok(KeyShape::Bitcoin)
    );
    for (version, compressed) in [(0x80, false), (0x80, true), (0xef, false), (0xef, true)] {
        assert_eq!(classify(&wif(version, compressed)), Ok(KeyShape::Bitcoin));
    }
}

#[test]
fn a_wif_with_another_version_or_flag_is_no_bitcoin_key() {
    let mut payload = vec![0x81];
    payload.extend([7u8; 32]);
    payload.extend([9u8; 4]);
    assert_eq!(classify(&base58(&payload)), Err(LineRefusal::Network));
    let mut flagged = vec![0x80];
    flagged.extend([7u8; 32]);
    flagged.extend([2u8, 9, 9, 9, 9]);
    assert_eq!(classify(&base58(&flagged)), Err(LineRefusal::Network));
}

#[test]
fn base58_of_sixty_four_bytes_or_a_json_array_of_them_is_solana() {
    assert_eq!(classify(&base58(&counting(64))), Ok(KeyShape::Solana));
    let array: Vec<String> = counting(64).iter().map(u8::to_string).collect();
    assert_eq!(
        classify(&format!("[{}]", array.join(","))),
        Ok(KeyShape::Solana)
    );
    assert_eq!(
        classify(&format!("[{}]", array.join(", "))),
        Ok(KeyShape::Solana)
    );
}

#[test]
fn a_json_array_that_is_not_sixty_four_bytes_is_no_key() {
    let short: Vec<String> = counting(32).iter().map(u8::to_string).collect();
    assert_eq!(
        classify(&format!("[{}]", short.join(","))),
        Err(LineRefusal::Format)
    );
    assert_eq!(classify("[1,2,300]"), Err(LineRefusal::Format));
}

#[test]
fn suiprivkey_bech32_and_flagged_base64_are_sui() {
    let data = "q".repeat(59);
    assert_eq!(classify(&format!("suiprivkey1{data}")), Ok(KeyShape::Sui));
    let upper = format!("SUIPRIVKEY1{}", data.to_uppercase());
    assert_eq!(classify(&upper), Ok(KeyShape::Sui));
    let mut flagged = vec![0u8];
    flagged.extend(counting(32));
    assert_eq!(classify(&STANDARD.encode(&flagged)), Ok(KeyShape::Sui));
}

#[test]
fn one_hundred_twenty_eight_hex_is_ton() {
    let key = format!("{:0128x}", 5);
    assert_eq!(classify(&key), Ok(KeyShape::Ton));
}

#[test]
fn a_cosmos_prefix_before_64_hex_is_cosmos_and_bare_64_hex_stays_evm() {
    let digits = format!("{:064x}", 5);
    assert_eq!(classify(&format!("cosmos:{digits}")), Ok(KeyShape::Cosmos));
    assert_eq!(
        classify(&format!("cosmos:0x{digits}")),
        Ok(KeyShape::Cosmos)
    );
    assert_eq!(classify(&digits), Ok(KeyShape::Evm));
    for line in [
        format!("cosmos:{}", &digits[1..]),
        format!("cosmos: {digits}"),
        format!("COSMOS:{digits}"),
        format!("atom:{digits}"),
        format!("cosmos:{:0128x}", 5),
        "cosmos:".to_owned(),
    ] {
        assert_eq!(classify(&line), Err(LineRefusal::Format), "{line}");
    }
}

#[test]
fn a_seed_phrase_or_text_is_an_unrecognized_format() {
    let words =
        "abandon ability able about above absent absorb abstract absurd abuse access accident";
    assert_eq!(classify(words), Err(LineRefusal::Format));
    assert_eq!(classify("hello"), Err(LineRefusal::Format));
    assert_eq!(
        classify("ключ-ключ-ключ-ключ-ключ-ключ-ключ-ключ"),
        Err(LineRefusal::Format)
    );
}

#[test]
fn a_key_like_word_that_fits_no_network_is_an_undetected_network() {
    // An EVM address, base58 of 40 bytes and 63 hex: each looks like a key, none is one.
    assert_eq!(
        classify(&format!("0x{}", "ab".repeat(20))),
        Err(LineRefusal::Network)
    );
    assert_eq!(classify(&base58(&counting(40))), Err(LineRefusal::Network));
    assert_eq!(classify(&"c".repeat(63)), Err(LineRefusal::Network));
}

#[test]
fn a_short_word_is_a_format_and_not_a_network_question() {
    assert_eq!(classify("0xabc"), Err(LineRefusal::Format));
    assert_eq!(classify(&"z".repeat(31)), Err(LineRefusal::Format));
}
