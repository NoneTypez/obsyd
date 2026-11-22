//! Cosmos keys inside the vault (N06, ADR 0057): a `cosmos:` line of 64 hex digits, the compressed public key and its
//! HASH160 that leave, «Show key» as the 64 hex digits wallets take. Vectors of a public test mnemonic through
//! `signer/cosmos/vectors.json`; no key here belongs to anybody.

use serde_json::Value;

use super::bitcoin::hash160;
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

fn vectors() -> Vec<Value> {
    let all: Value =
        serde_json::from_str(include_str!("../signer/cosmos/vectors.json")).expect("vectors parse");
    all["accounts"].as_array().expect("vectors").clone()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn line(vector: &Value) -> String {
    format!("cosmos:{}", vector["key"].as_str().expect("key"))
}

#[test]
fn the_mnemonic_keys_give_their_compressed_public_keys() {
    let list = vectors();
    assert_eq!(list.len(), 3);
    for vector in list {
        let key = CosmosKey::parse(&line(&vector)).expect("valid");
        assert_eq!(
            hex(key.public_key().as_bytes()),
            vector["pubkey"].as_str().expect("pubkey")
        );
    }
}

#[test]
fn a_line_takes_0x_upper_case_digits_and_spaces_around() {
    let vector = &vectors()[0];
    let digits = vector["key"].as_str().expect("key");
    let plain = CosmosKey::parse(&line(vector)).expect("valid").key_hash();
    for text in [
        format!("cosmos:0x{digits}"),
        format!("cosmos:{}", digits.to_uppercase()),
        format!("  cosmos:{digits}\t"),
    ] {
        assert_eq!(CosmosKey::parse(&text).expect("valid").key_hash(), plain);
    }
}

#[test]
fn a_line_without_the_prefix_or_of_another_shape_is_a_format_refusal() {
    let digits = vectors()[0]["key"].as_str().expect("key").to_owned();
    for text in [
        digits.clone(),
        format!("COSMOS:{digits}"),
        format!("atom:{digits}"),
        format!("cosmos: {digits}"),
        format!("cosmos:{}", &digits[1..]),
        format!("cosmos:{digits}00"),
        "cosmos:".to_owned(),
        format!("cosmos:{}", "g".repeat(64)),
    ] {
        assert_eq!(
            CosmosKey::parse(&text).err(),
            Some(CosmosKeyRefusal::Format),
            "{text}"
        );
    }
}

#[test]
fn zero_and_numbers_from_the_order_up_are_out_of_range() {
    for digits in ["0".repeat(64), ORDER.to_owned(), "f".repeat(64)] {
        assert_eq!(
            CosmosKey::parse(&format!("cosmos:{digits}")).err(),
            Some(CosmosKeyRefusal::OutOfRange)
        );
    }
}

#[test]
fn a_cosmos_key_never_prints_itself() {
    let key = CosmosKey::parse(&line(&vectors()[0])).expect("valid");
    assert_eq!(format!("{key:?}"), "CosmosKey(<redacted>)");
}

#[test]
fn a_generated_key_has_a_hash_of_its_own() {
    let key = CosmosKey::generate().expect("generates");
    assert_ne!(
        CosmosKey::generate().expect("generates").key_hash(),
        key.key_hash()
    );
}

#[test]
fn the_key_hash_is_the_bitcoin_hash160_of_the_same_number() {
    // One secp256k1 number, one compressed public key, one HASH160: Cosmos and Bitcoin P2WPKH share the 20 bytes.
    let vector = &vectors()[1];
    let cosmos = CosmosKey::parse(&line(vector)).expect("valid");
    let evm = EvmKey::parse(vector["key"].as_str().expect("key")).expect("valid");
    assert_eq!(
        cosmos.key_hash().as_bytes(),
        &hash160(&evm.compressed_public_key())
    );
}

#[test]
fn a_stored_key_gives_its_hash_and_shows_as_64_hex_digits_after_the_password() {
    let mut vault = open_vault();
    let vector = &vectors()[2];
    let key = CosmosKey::parse(&line(vector)).expect("valid");
    let hash = key.key_hash();
    let id = vault.put_cosmos_key(key).expect("stores");
    assert_eq!(vault.cosmos_key_hash(id), Ok(hash));
    let wrong = vault.reveal_cosmos_key(id, &PasswordInput::new("wrong-pass-0000".to_owned()));
    assert_eq!(wrong.err(), Some(VaultError::WrongPassword));
    let shown = vault
        .reveal_cosmos_key(id, &PasswordInput::new(PASSWORD.to_owned()))
        .expect("shows");
    assert_eq!(shown.value.as_str(), vector["key"].as_str().expect("key"));
    assert_eq!(shown.hide_after_ms, 30_000);
}

#[test]
fn a_locked_vault_gives_no_hash() {
    let mut vault = open_vault();
    let key = CosmosKey::parse(&line(&vectors()[0])).expect("valid");
    let id = vault.put_cosmos_key(key).expect("stores");
    vault.lock();
    assert_eq!(vault.cosmos_key_hash(id).err(), Some(VaultError::Locked));
}
