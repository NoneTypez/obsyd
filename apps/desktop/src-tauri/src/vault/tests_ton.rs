//! TON keys inside the vault (N05, ADR 0056): a 128-hex line (secret ‖ public, the `@ton/crypto` secret key) whose
//! public half must be the key of its secret half; the account hash of the W5R1 wallet of the key; «Show key» as the
//! same 128 hex. Vectors of RFC 8032 through `signer/ton/vectors.json`; no key here belongs to anybody.

use serde_json::Value;

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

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
    let file: Value =
        serde_json::from_str(include_str!("../signer/ton/vectors.json")).expect("vectors parse");
    file["rfc8032"].as_array().expect("list").clone()
}

fn field(vector: &Value, name: &str) -> String {
    vector[name].as_str().expect(name).to_owned()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[test]
fn every_rfc8032_secret_key_gives_its_public_key_and_wallet_account() {
    for vector in vectors() {
        let key = TonKey::parse(&field(&vector, "secretKey")).expect("128 hex");
        let public = key.public_key();
        assert_eq!(hex(public.as_bytes()), field(&vector, "public"));
        assert_eq!(hex(&public.account_hash()), field(&vector, "account"));
    }
}

#[test]
fn a_line_is_trimmed_and_upper_case_hex_is_read() {
    let line = field(&vectors()[0], "secretKey");
    assert!(TonKey::parse(&format!("  {line}\t")).is_ok());
    assert!(TonKey::parse(&line.to_uppercase()).is_ok());
}

#[test]
fn a_public_half_that_is_not_the_key_of_the_secret_half_is_a_format_refusal() {
    let list = vectors();
    let mixed = format!("{}{}", field(&list[0], "secret"), field(&list[1], "public"));
    assert_eq!(TonKey::parse(&mixed).err(), Some(TonKeyRefusal::Format));
}

#[test]
fn other_shapes_are_format_refusals() {
    let vector = &vectors()[0];
    let line = field(vector, "secretKey");
    let secret_only = field(vector, "secret");
    let with_prefix = format!("0x{line}");
    let not_hex = format!("{}zz", &line[..126]);
    let longer = format!("{line}00");
    for text in [
        "",
        "not a key",
        &secret_only,
        &with_prefix,
        &not_hex,
        &longer,
        &line[..127],
    ] {
        assert_eq!(
            TonKey::parse(text).err(),
            Some(TonKeyRefusal::Format),
            "{text}"
        );
    }
}

#[test]
fn a_ton_key_never_prints_itself() {
    let key = TonKey::parse(&field(&vectors()[0], "secretKey")).expect("valid");
    assert_eq!(format!("{key:?}"), "TonKey(<redacted>)");
}

#[test]
fn a_generated_key_round_trips_through_its_secret_key_line() {
    let key = TonKey::generate().expect("generates");
    let again = TonKey::parse(&key.to_secret_key()).expect("valid");
    assert_eq!(again.public_key(), key.public_key());
    assert_ne!(
        TonKey::generate().expect("generates").public_key(),
        key.public_key()
    );
}

#[test]
fn a_stored_key_gives_its_public_key_and_shows_as_hex_after_the_password() {
    let mut vault = open_vault();
    let vector = &vectors()[2];
    let key = TonKey::parse(&field(vector, "secretKey").to_uppercase()).expect("valid");
    let public = key.public_key();
    let id = vault.put_ton_key(key).expect("stores");
    assert_eq!(vault.ton_public_key(id), Ok(public));
    let wrong = vault.reveal_ton_key(id, &PasswordInput::new("wrong-pass-0000".to_owned()));
    assert_eq!(wrong.err(), Some(VaultError::WrongPassword));
    let shown = vault
        .reveal_ton_key(id, &PasswordInput::new(PASSWORD.to_owned()))
        .expect("shows");
    assert_eq!(shown.value.as_str(), field(vector, "secretKey"));
    assert_eq!(shown.hide_after_ms, 30_000);
}

#[test]
fn the_cell_hash_of_an_empty_cell_is_the_known_one() {
    assert_eq!(
        hex(&ton_cell::empty_cell_hash()),
        "96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7"
    );
}
