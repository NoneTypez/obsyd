//! Bitcoin keys inside the vault (N03, ADR 0054): WIF lines with their checksum, the compressed public key and its
//! HASH160 that leave, «Show key» as a compressed WIF. Vectors from BIP-84 and the Bitcoin wiki through
//! `signer/bitcoin/vectors.json`; no key here belongs to anybody.

use serde_json::Value;
use sha2::{Digest, Sha256};

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};
/// The order of secp256k1 (SEC 2).
const ORDER: &str = "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141";

fn open_vault() -> Vault<MemoryStore, ManualClock> {
    let mut vault = Vault::new(
        MemoryStore::new(),
        ManualClock::new(1_000_000),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    vault
        .create(&PasswordInput::new(PASSWORD.to_owned()))
        .expect("creates");
    vault
}

fn vectors() -> Value {
    serde_json::from_str(include_str!("../signer/bitcoin/vectors.json")).expect("vectors parse")
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn bytes(text: &str) -> Vec<u8> {
    (0..text.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(&text[at..at + 2], 16).expect("hex"))
        .collect()
}

/// A WIF with a correct checksum around any payload: version, key bytes, an optional 0x01.
fn wif_of(version: u8, key: &[u8], compressed: bool) -> String {
    let mut payload = vec![version];
    payload.extend_from_slice(key);
    if compressed {
        payload.push(1);
    }
    let sum = Sha256::digest(Sha256::digest(&payload));
    payload.extend_from_slice(&sum[..4]);
    base58::encode(&payload).as_str().to_owned()
}

#[test]
fn bip84_keys_give_their_compressed_public_keys() {
    let list = vectors()["bip84"].as_array().expect("vectors").clone();
    assert_eq!(list.len(), 3);
    for vector in list {
        let key = BitcoinKey::parse_wif(vector["wif"].as_str().expect("wif")).expect("valid");
        assert_eq!(
            hex(key.public_key().as_bytes()),
            vector["pubkey"].as_str().expect("pubkey")
        );
    }
}

#[test]
fn the_uncompressed_and_compressed_wif_of_one_key_are_the_same_key() {
    let wif = &vectors()["wif"];
    let compressed = wif["compressed"].as_str().expect("compressed");
    let uncompressed =
        BitcoinKey::parse_wif(wif["uncompressed"].as_str().expect("wif")).expect("valid");
    assert_eq!(uncompressed.to_wif().as_str(), compressed);
    let again = BitcoinKey::parse_wif(compressed).expect("valid");
    assert_eq!(again.to_wif().as_str(), compressed);
    assert_eq!(again.key_hash(), uncompressed.key_hash());
    let key = bytes(&wif["key"].as_str().expect("key").to_lowercase());
    assert_eq!(wif_of(0x80, &key, true), compressed);
}

#[test]
fn a_wif_line_is_trimmed() {
    let compressed = vectors()["wif"]["compressed"]
        .as_str()
        .expect("wif")
        .to_owned();
    assert!(BitcoinKey::parse_wif(&format!("  {compressed}\t")).is_ok());
}

#[test]
fn a_wrong_checksum_or_a_wrong_shape_is_a_format_refusal() {
    let compressed = vectors()["wif"]["compressed"]
        .as_str()
        .expect("wif")
        .to_owned();
    let broken = format!("{}8", &compressed[..compressed.len() - 1]);
    assert_eq!(
        BitcoinKey::parse_wif(&broken).err(),
        Some(BitcoinKeyRefusal::Format)
    );
    for line in ["", "not a key", "0OIl", &compressed[1..]] {
        assert_eq!(
            BitcoinKey::parse_wif(line).err(),
            Some(BitcoinKeyRefusal::Format)
        );
    }
    let key = [7u8; 32];
    let wrong_flag = wif_of_flag(&key, 2);
    assert_eq!(
        BitcoinKey::parse_wif(&wrong_flag).err(),
        Some(BitcoinKeyRefusal::Format)
    );
    assert_eq!(
        BitcoinKey::parse_wif(&wif_of(0x81, &key, true)).err(),
        Some(BitcoinKeyRefusal::Format)
    );
}

/// A 38-byte WIF whose last payload byte is not the 0x01 of a compressed key.
fn wif_of_flag(key: &[u8], flag: u8) -> String {
    let mut payload = vec![0x80];
    payload.extend_from_slice(key);
    payload.push(flag);
    let sum = Sha256::digest(Sha256::digest(&payload));
    payload.extend_from_slice(&sum[..4]);
    base58::encode(&payload).as_str().to_owned()
}

#[test]
fn a_testnet_key_is_refused_as_another_network() {
    let line = wif_of(0xef, &[7u8; 32], true);
    assert_eq!(
        BitcoinKey::parse_wif(&line).err(),
        Some(BitcoinKeyRefusal::Testnet)
    );
}

#[test]
fn zero_and_numbers_from_the_order_up_are_out_of_range() {
    for key in [vec![0u8; 32], bytes(ORDER), vec![0xff; 32]] {
        let line = wif_of(0x80, &key, true);
        assert_eq!(
            BitcoinKey::parse_wif(&line).err(),
            Some(BitcoinKeyRefusal::OutOfRange)
        );
    }
}

#[test]
fn a_bitcoin_key_never_prints_itself() {
    let compressed = vectors()["wif"]["compressed"]
        .as_str()
        .expect("wif")
        .to_owned();
    let key = BitcoinKey::parse_wif(&compressed).expect("valid");
    assert_eq!(format!("{key:?}"), "BitcoinKey(<redacted>)");
}

#[test]
fn a_generated_key_round_trips_through_its_wif() {
    let key = BitcoinKey::generate().expect("generates");
    let again = BitcoinKey::parse_wif(&key.to_wif()).expect("valid");
    assert_eq!(again.key_hash(), key.key_hash());
    assert_ne!(
        BitcoinKey::generate().expect("generates").key_hash(),
        key.key_hash()
    );
}

#[test]
fn a_stored_key_gives_its_hash_and_shows_as_a_compressed_wif_after_the_password() {
    let mut vault = open_vault();
    let compressed = vectors()["wif"]["compressed"]
        .as_str()
        .expect("wif")
        .to_owned();
    let key = BitcoinKey::parse_wif(&compressed).expect("valid");
    let hash = key.key_hash();
    let id = vault.put_bitcoin_key(key).expect("stores");
    assert_eq!(vault.bitcoin_key_hash(id), Ok(hash));
    let wrong = vault.reveal_bitcoin_key(id, &PasswordInput::new("wrong-pass-0000".to_owned()));
    assert_eq!(wrong.err(), Some(VaultError::WrongPassword));
    let shown = vault
        .reveal_bitcoin_key(id, &PasswordInput::new(PASSWORD.to_owned()))
        .expect("shows");
    assert_eq!(shown.value.as_str(), compressed);
    assert_eq!(shown.hide_after_ms, 30_000);
}

#[test]
fn base58_keeps_leading_zeros_and_refuses_other_characters() {
    let encoded = base58::encode(&[0, 0, 1, 2, 255]);
    assert!(encoded.starts_with("11"));
    assert_eq!(
        base58::decode(&encoded).expect("decodes").as_slice(),
        &[0, 0, 1, 2, 255]
    );
    assert!(base58::decode("0OIl").is_none());
    assert_eq!(base58::decode("").expect("empty").len(), 0);
}
