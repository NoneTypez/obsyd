//! EVM keys inside the vault (N01, ADR 0036): generation, import of a hex line, the public key that leaves.
//! The curve values come from SEC 2 through `signer/evm/vectors.json`; no key here belongs to anybody.

use serde_json::Value;

use super::secret::probe;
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

fn sec2(name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../signer/evm/vectors.json")).expect("vectors parse");
    vectors["sec2"][name]
        .as_str()
        .expect("a hex value")
        .to_owned()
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

/// `left - right` for big-endian numbers of one length, `left >= right`.
fn subtract(left: &str, right: &str) -> String {
    let (left, right) = (bytes(left), bytes(right));
    let mut out = vec![0u8; left.len()];
    let mut borrow = 0i16;
    for at in (0..left.len()).rev() {
        let mut digit = i16::from(left[at]) - i16::from(right[at]) - borrow;
        borrow = i16::from(digit < 0);
        if digit < 0 {
            digit += 256;
        }
        out[at] = u8::try_from(digit).expect("a byte");
    }
    hex(&out)
}

fn one() -> String {
    format!("{:064x}", 1)
}

#[test]
fn key_one_gives_the_generator_and_key_n_minus_one_gives_its_negation() {
    let generator = format!("04{}{}", sec2("gx"), sec2("gy"));
    let key = EvmKey::parse(&one()).expect("1 is a valid key");
    assert_eq!(key.public_key().to_hex(), format!("0x{generator}"));
    let last = EvmKey::parse(&subtract(&sec2("n"), &one())).expect("n - 1 is a valid key");
    let negated = format!("04{}{}", sec2("gx"), subtract(&sec2("p"), &sec2("gy")));
    assert_eq!(hex(last.public_key().as_bytes()), negated);
}

#[test]
fn a_line_may_carry_0x_spaces_around_and_upper_case_digits() {
    let plain = EvmKey::parse(&one()).expect("plain").public_key();
    for line in [
        format!("0x{}", one()),
        format!("  {}\t", one()),
        format!("0X{}", one()),
        format!("0x{}", one().to_uppercase()),
    ] {
        assert_eq!(EvmKey::parse(&line).expect("accepted").public_key(), plain);
    }
}

#[test]
fn a_line_that_is_not_64_hex_digits_is_refused_for_its_format() {
    let short = one()[1..].to_owned();
    let long = format!("{}0", one());
    let not_hex = format!("{}g", &one()[1..]);
    let inner_space = format!("{} {}", &one()[..32], &one()[32..]);
    for line in [
        "",
        "0x",
        short.as_str(),
        long.as_str(),
        not_hex.as_str(),
        inner_space.as_str(),
    ] {
        assert_eq!(
            EvmKey::parse(line).err(),
            Some(EvmKeyRefusal::Format),
            "{line:?}"
        );
    }
}

#[test]
fn zero_and_numbers_from_n_up_are_refused_as_out_of_range() {
    let zero = format!("{:064x}", 0);
    let n = sec2("n");
    let max = "f".repeat(64);
    for line in [zero.as_str(), n.as_str(), max.as_str()] {
        assert_eq!(EvmKey::parse(line).err(), Some(EvmKeyRefusal::OutOfRange));
    }
}

#[test]
fn generated_keys_differ_and_give_uncompressed_public_keys() {
    let first = EvmKey::generate().expect("draws").public_key();
    let second = EvmKey::generate().expect("draws").public_key();
    assert_ne!(first, second);
    assert_eq!(first.as_bytes().len(), 65);
    assert_eq!(first.as_bytes()[0], 0x04);
    assert!(first.to_hex().starts_with("0x04"));
}

#[test]
fn a_stored_key_gives_back_the_same_public_key_and_is_a_private_key_record() {
    let mut vault = open_vault();
    let key = EvmKey::parse(&one()).expect("valid");
    let public = key.public_key();
    let id = vault.put_evm_key(key).expect("stores");
    assert_eq!(vault.evm_public_key(id).expect("reads"), public);
    let record = vault.store_mut().records_mut()[&id].clone();
    assert_eq!(record.kind, SecretKind::PrivateKey);
    let revealed = vault
        .reveal(id, &PasswordInput::new(PASSWORD.to_owned()))
        .expect("reveals");
    assert_eq!(hex(revealed.value.expose()), one());
}

#[test]
fn a_locked_vault_neither_stores_nor_reads_an_evm_key() {
    let mut vault = open_vault();
    let id = vault
        .put_evm_key(EvmKey::generate().expect("draws"))
        .expect("stores");
    vault.lock();
    let key = EvmKey::generate().expect("draws");
    assert_eq!(vault.put_evm_key(key).err(), Some(VaultError::Locked));
    assert_eq!(vault.evm_public_key(id).err(), Some(VaultError::Locked));
}

#[test]
fn another_kind_of_secret_is_not_read_as_an_evm_key() {
    let mut vault = open_vault();
    let id = vault
        .put(SecretKind::Seed, SecretBytes::new(bytes(&one())))
        .expect("stores");
    assert_eq!(
        vault.evm_public_key(id).err(),
        Some(VaultError::WrongSecretKind)
    );
    assert_eq!(
        vault.evm_public_key(SecretId(999)).err(),
        Some(VaultError::UnknownSecret)
    );
}

#[test]
fn an_evm_key_names_no_digit_of_itself_and_is_wiped_once_on_drop() {
    let key = EvmKey::parse(&format!("{:064x}", 0xabcdef_u32)).expect("valid");
    for shown in [format!("{key:?}"), format!("{key:#?}")] {
        assert!(!shown.contains("abcdef"), "{shown}");
        assert!(shown.contains("redacted"), "{shown}");
    }
    let before = probe::wipes();
    drop(key);
    assert_eq!(probe::wipes(), before + 1);
}
