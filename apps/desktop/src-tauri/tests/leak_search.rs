//! Z03: the searcher of the end-to-end security tests finds a secret in every form it can be written in, wherever
//! it is planted — so its «not found» in `secrets_sweep.rs` means something. Every value is fictional.

mod common;

use std::fs;

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use bech32::{Bech32, Hrp};
use common::Scratch;
use common::evm::opened_vault;
use common::leak::{Haystack, Secret};
use common::leak_places::database_values;
use obsyd_core::db::{NewProfile, Profiles};
use obsyd_core::vault::base58;

const KEY: [u8; 32] = [
    0x4c, 0x08, 0x83, 0xa6, 0x91, 0x02, 0x93, 0x7d, 0x62, 0x31, 0x47, 0x1b, 0x5d, 0xbb, 0x62, 0x04,
    0xfe, 0x51, 0x29, 0x61, 0x70, 0x82, 0x79, 0x2a, 0xe4, 0x68, 0xd0, 0x1a, 0x3f, 0x36, 0x23, 0x18,
];

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn key() -> Secret {
    Secret::bytes("the key", &KEY, &[])
}

fn found(place: &str, text: &str, secret: &Secret) -> Vec<String> {
    let mut hay = Haystack::default();
    hay.add(place, text.as_bytes().to_vec());
    hay.places_of(secret)
}

#[test]
fn a_key_is_found_in_hex_of_either_case_and_with_0x() {
    let lower = hex(&KEY);
    for text in [
        format!("key={lower}"),
        format!("0x{}", lower.to_uppercase()),
    ] {
        assert_eq!(found("line", &text, &key()), ["line"], "{text}");
    }
}

#[test]
fn a_key_is_found_in_base64_and_base58_at_any_offset() {
    for prefix in 0..3 {
        let mut bytes = vec![0x00; prefix];
        bytes.extend_from_slice(&KEY);
        for text in [STANDARD.encode(&bytes), URL_SAFE_NO_PAD.encode(&bytes)] {
            assert_eq!(found("json", &text, &key()), ["json"], "{prefix}: {text}");
        }
    }
    let text = base58::encode(&KEY).to_string();
    assert_eq!(found("json", &text, &key()), ["json"]);
}

#[test]
fn a_key_is_found_in_bech32_behind_a_flag_byte() {
    for flag in 0..5 {
        let mut bytes = vec![0x00; flag];
        bytes.extend_from_slice(&KEY);
        let hrp = Hrp::parse("someprefix").expect("an hrp");
        let text = bech32::encode::<Bech32>(hrp, &bytes).expect("encodes");
        assert_eq!(found("text", &text, &key()), ["text"], "{flag}: {text}");
    }
}

#[test]
fn the_raw_bytes_of_a_key_are_found_in_a_file() {
    let scratch = Scratch::new();
    let mut bytes = b"\x00\x01binary header".to_vec();
    bytes.extend_from_slice(&KEY[3..20]);
    fs::create_dir_all(scratch.file("folder/inner")).expect("a folder");
    fs::write(scratch.file("folder/inner/blob.bin"), &bytes).expect("writes");
    fs::write(scratch.file("folder/clean.txt"), "nothing here").expect("writes");
    let mut hay = Haystack::default();
    hay.add_files("disk", &scratch.file("folder"));
    assert_eq!(hay.places_of(&key()), ["disk/inner/blob.bin"]);
}

#[test]
fn a_piece_of_sixteen_characters_is_found_and_fifteen_are_not() {
    let secret = Secret::text("a password", "harbor-lamp-42-silent-river");
    assert_eq!(found("log", "…lamp-42-silent-r…", &secret), ["log"]);
    assert!(found("log", "…lamp-42-silent-…", &secret).is_empty());
    let short = Secret::text("a short password", "pass-0714");
    assert_eq!(found("log", "user:PASS-0714@host", &short), ["log"]);
}

#[test]
fn a_text_secret_is_found_as_hex_or_base64_of_its_bytes() {
    let secret = Secret::text("a token", "fictional-discord-token-5b9e");
    let hexed = hex(b"fictional-discord-token-5b9e");
    let encoded = STANDARD.encode(b"Bearer fictional-discord-token-5b9e");
    assert_eq!(found("event", &hexed, &secret), ["event"]);
    assert_eq!(found("event", &encoded, &secret), ["event"]);
}

#[test]
fn a_piece_the_secret_shares_with_a_public_text_is_not_a_finding() {
    let secret = Secret::text("an api secret", "fictional-binance-secret-ok")
        .beside(&["fictional-binance-key-ok"]);
    assert!(found("traffic", "key fictional-binance-key-ok", &secret).is_empty());
    assert_eq!(
        found("traffic", "nance-secret-ok", &secret),
        Vec::<String>::new()
    );
    assert_eq!(found("traffic", "binance-secret-ok", &secret), ["traffic"]);
}

#[test]
fn a_key_planted_in_a_table_of_the_database_is_found() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let database = vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 001".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: format!("see {}", base58::encode(&KEY).as_str()),
        })
        .expect("a profile");
    let mut hay = Haystack::default();
    database_values(&mut hay, &database);
    assert_eq!(hay.places_of(&key()), ["table profiles"]);
    let clean = Secret::text("absent", "never-written-anywhere-0001");
    assert!(hay.places_of(&clean).is_empty());
}
