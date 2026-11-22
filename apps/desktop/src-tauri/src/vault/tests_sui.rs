//! Sui keys inside the vault (N07, ADR 0058): a `suiprivkey1…` line (bech32 of the Ed25519 flag and the secret) or
//! the older base64 of the same 33 bytes; other signature schemes are refused as such; the account of the key is
//! BLAKE2b-256 of the flag and the public key; «Show key» gives `suiprivkey1…`. Vectors of RFC 8032 through
//! `signer/sui/vectors.json`; no key here belongs to anybody.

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

fn file() -> Value {
    serde_json::from_str(include_str!("../signer/sui/vectors.json")).expect("vectors parse")
}

fn vectors() -> Vec<Value> {
    file()["rfc8032"].as_array().expect("list").clone()
}

fn field(vector: &Value, name: &str) -> String {
    vector[name].as_str().expect(name).to_owned()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[test]
fn every_rfc8032_key_gives_its_public_key_and_account_in_both_forms() {
    let list = vectors();
    assert_eq!(list.len(), 4);
    for vector in list {
        for form in ["suiprivkey", "base64"] {
            let key = SuiKey::parse(&field(&vector, form)).expect(form);
            let public = key.public_key();
            assert_eq!(hex(public.as_bytes()), field(&vector, "public"), "{form}");
            let account = format!("0x{}", hex(public.account().as_bytes()));
            assert_eq!(account, field(&vector, "address"), "{form}");
        }
    }
}

#[test]
fn the_private_key_line_is_the_suiprivkey_of_the_vector() {
    for vector in vectors() {
        let key = SuiKey::parse(&field(&vector, "base64")).expect("valid");
        assert_eq!(key.to_private_key().as_str(), field(&vector, "suiprivkey"));
    }
}

#[test]
fn a_line_is_trimmed_and_an_upper_case_bech32_is_read() {
    let line = field(&vectors()[0], "suiprivkey");
    assert!(SuiKey::parse(&format!("  {line}\t")).is_ok());
    assert!(SuiKey::parse(&line.to_uppercase()).is_ok());
}

#[test]
fn keys_of_other_signature_schemes_are_refused_as_such() {
    let others = &file()["otherSchemes"];
    for scheme in ["secp256k1", "secp256r1"] {
        let line = others[scheme].as_str().expect(scheme);
        assert_eq!(
            SuiKey::parse(line).err(),
            Some(SuiKeyRefusal::Scheme),
            "{scheme}"
        );
    }
}

#[test]
fn other_shapes_are_format_refusals() {
    let line = field(&vectors()[0], "suiprivkey");
    let mut wrong_sum = line.clone();
    let last = if line.ends_with('q') { "p" } else { "q" };
    wrong_sum.replace_range(line.len() - 1.., last);
    let mixed = format!("{}{}", &line[..20], line[20..].to_uppercase());
    let other_prefix = line.replacen("suiprivkey", "suiprivkex", 1);
    let short = &line[..line.len() - 1];
    let base64_of_32 = "nWGxne/9WmC6hEr0kuwsxERJxWl7MmkZcDusAxyuf2A=";
    for text in [
        "",
        "not a key",
        wrong_sum.as_str(),
        mixed.as_str(),
        other_prefix.as_str(),
        short,
        base64_of_32,
    ] {
        assert_eq!(
            SuiKey::parse(text).err(),
            Some(SuiKeyRefusal::Format),
            "{text}"
        );
    }
}

#[test]
fn a_sui_key_never_prints_itself() {
    let key = SuiKey::parse(&field(&vectors()[0], "suiprivkey")).expect("valid");
    assert_eq!(format!("{key:?}"), "SuiKey(<redacted>)");
}

#[test]
fn a_generated_key_round_trips_through_its_private_key_line() {
    let key = SuiKey::generate().expect("generates");
    let again = SuiKey::parse(&key.to_private_key()).expect("valid");
    assert_eq!(again.public_key(), key.public_key());
    assert_ne!(
        SuiKey::generate().expect("generates").public_key(),
        key.public_key()
    );
}

#[test]
fn a_stored_key_gives_its_public_key_and_shows_as_suiprivkey_after_the_password() {
    let mut vault = open_vault();
    let vector = &vectors()[2];
    let key = SuiKey::parse(&field(vector, "base64")).expect("valid");
    let public = key.public_key();
    let id = vault.put_sui_key(key).expect("stores");
    assert_eq!(vault.sui_public_key(id), Ok(public));
    let wrong = vault.reveal_sui_key(id, &PasswordInput::new("wrong-pass-0000".to_owned()));
    assert_eq!(wrong.err(), Some(VaultError::WrongPassword));
    let shown = vault
        .reveal_sui_key(id, &PasswordInput::new(PASSWORD.to_owned()))
        .expect("shows");
    assert_eq!(shown.value.as_str(), field(vector, "suiprivkey"));
    assert_eq!(shown.hide_after_ms, 30_000);
}

#[test]
fn blake2b_256_of_abc_is_the_known_digest() {
    // BLAKE2b with a 32-byte digest and no key, of "abc" (the RFC 7693 message; the 256-bit digest as Python's
    // hashlib.blake2b(b"abc", digest_size=32) gives it).
    assert_eq!(
        hex(&sui::blake2b_256(&[b"abc"])),
        "bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319"
    );
}
