//! Solana keys inside the vault (N04, ADR 0055): a 64-byte keypair line in base58 or as a `solana-keygen` array,
//! whose public half must be the key of its secret half; «Show key» as the base58 keypair. Vectors of RFC 8032
//! through `signer/solana/vectors.json`; no key here belongs to anybody.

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
        serde_json::from_str(include_str!("../signer/solana/vectors.json")).expect("vectors parse");
    file["rfc8032"].as_array().expect("list").clone()
}

fn field(vector: &Value, name: &str) -> String {
    vector[name].as_str().expect(name).to_owned()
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

/// The `solana-keygen` file form: a JSON array of the 64 keypair bytes.
fn array_of(keypair: &[u8]) -> String {
    let numbers: Vec<String> = keypair.iter().map(u8::to_string).collect();
    format!("[{}]", numbers.join(","))
}

fn keypair_bytes(vector: &Value) -> Vec<u8> {
    let mut keypair = bytes(&field(vector, "secret"));
    keypair.extend(bytes(&field(vector, "public")));
    keypair
}

#[test]
fn every_rfc8032_secret_gives_its_public_key_in_both_line_forms() {
    for vector in vectors() {
        let from_text = SolanaKey::parse(&field(&vector, "keypair")).expect("base58 keypair");
        assert_eq!(
            hex(from_text.public_key().as_bytes()),
            field(&vector, "public")
        );
        let from_array = SolanaKey::parse(&array_of(&keypair_bytes(&vector))).expect("array");
        assert_eq!(from_array.public_key(), from_text.public_key());
    }
}

#[test]
fn an_array_may_have_spaces_and_a_line_is_trimmed() {
    let vector = &vectors()[0];
    let spaced = array_of(&keypair_bytes(vector)).replace(',', ", ");
    assert!(SolanaKey::parse(&format!("  {spaced}\t")).is_ok());
    assert!(SolanaKey::parse(&format!(" {} ", field(vector, "keypair"))).is_ok());
}

#[test]
fn a_public_half_that_is_not_the_key_of_the_secret_half_is_a_format_refusal() {
    let list = vectors();
    let mut mixed = bytes(&field(&list[0], "secret"));
    mixed.extend(bytes(&field(&list[1], "public")));
    assert_eq!(
        SolanaKey::parse(&array_of(&mixed)).err(),
        Some(SolanaKeyRefusal::Format)
    );
    let text = base58::encode(&mixed);
    assert_eq!(
        SolanaKey::parse(&text).err(),
        Some(SolanaKeyRefusal::Format)
    );
}

#[test]
fn other_shapes_are_format_refusals() {
    let vector = &vectors()[0];
    let keypair = keypair_bytes(vector);
    let short = array_of(&keypair[..63]);
    let secret_only = base58::encode(&keypair[..32]);
    let address = field(vector, "address");
    let over = format!(
        "[{},256]",
        array_of(&keypair[..63]).trim_matches(['[', ']'])
    );
    for line in [
        "",
        "not a key",
        "0OIl",
        "[]",
        "[1,2,3]",
        &short,
        &over,
        &secret_only,
        &address,
    ] {
        assert_eq!(
            SolanaKey::parse(line).err(),
            Some(SolanaKeyRefusal::Format),
            "{line}"
        );
    }
}

#[test]
fn a_solana_key_never_prints_itself() {
    let key = SolanaKey::parse(&field(&vectors()[0], "keypair")).expect("valid");
    assert_eq!(format!("{key:?}"), "SolanaKey(<redacted>)");
}

#[test]
fn a_generated_key_round_trips_through_its_keypair_line() {
    let key = SolanaKey::generate().expect("generates");
    let again = SolanaKey::parse(&key.to_keypair()).expect("valid");
    assert_eq!(again.public_key(), key.public_key());
    assert_ne!(
        SolanaKey::generate().expect("generates").public_key(),
        key.public_key()
    );
}

#[test]
fn a_stored_key_gives_its_public_key_and_shows_as_a_keypair_after_the_password() {
    let mut vault = open_vault();
    let vector = &vectors()[2];
    let key = SolanaKey::parse(&field(vector, "keypair")).expect("valid");
    let public = key.public_key();
    let id = vault.put_solana_key(key).expect("stores");
    assert_eq!(vault.solana_public_key(id), Ok(public));
    let wrong = vault.reveal_solana_key(id, &PasswordInput::new("wrong-pass-0000".to_owned()));
    assert_eq!(wrong.err(), Some(VaultError::WrongPassword));
    let shown = vault
        .reveal_solana_key(id, &PasswordInput::new(PASSWORD.to_owned()))
        .expect("shows");
    assert_eq!(shown.value.as_str(), field(vector, "keypair"));
    assert_eq!(shown.hide_after_ms, 30_000);
}
