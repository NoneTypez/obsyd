//! Keys held for a run (RN01a, Q26 option A, ADR 0051): the vault gives a run its wallets' keys as an object that
//! can only sign a hash; locking the vault does not touch it. Signatures are checked byte for byte against
//! unmodified viem (`signer/evm/tx_vectors.json`, fictional keys).

use serde_json::Value;

use super::*;
use crate::signer::evm::tx::{Eip1559Tx, WireTx};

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

struct Case {
    key: String,
    tx: Eip1559Tx,
    raw: String,
}

fn cases() -> Vec<Case> {
    let file: Value =
        serde_json::from_str(include_str!("../signer/evm/tx_vectors.json")).expect("parses");
    let vectors = file["vectors"].as_array().expect("vectors").clone();
    vectors
        .into_iter()
        .map(|vector| {
            let wire: WireTx = serde_json::from_value(vector["tx"].clone()).expect("a tx");
            Case {
                key: vector["key"].as_str().expect("key").to_owned(),
                tx: Eip1559Tx::from_wire(&wire).expect("valid"),
                raw: vector["raw"].as_str().expect("raw").to_owned(),
            }
        })
        .collect()
}

fn hex(bytes: &[u8]) -> String {
    let digits: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("0x{digits}")
}

fn stored(vault: &mut Vault<MemoryStore, ManualClock>, key: &str) -> SecretId {
    vault
        .put_evm_key(EvmKey::parse(key).expect("a key"))
        .expect("stores")
}

#[test]
fn held_keys_sign_every_vector_exactly_as_viem() {
    let mut vault = open_vault();
    let cases = cases();
    let ids: Vec<SecretId> = cases
        .iter()
        .map(|case| stored(&mut vault, &case.key))
        .collect();
    let held = vault.hold_evm_keys(&ids).expect("holds");
    assert_eq!(held.len(), cases.len());
    for (case, id) in cases.iter().zip(&ids) {
        let signature = held
            .sign_prehash(*id, &case.tx.signing_hash())
            .expect("signs");
        assert_eq!(hex(&case.tx.signed(&signature)), case.raw);
    }
}

#[test]
fn held_keys_keep_signing_after_the_vault_locks() {
    let mut vault = open_vault();
    let case = cases().remove(0);
    let id = stored(&mut vault, &case.key);
    let held = vault.hold_evm_keys(&[id]).expect("holds");
    vault.lock();
    assert_eq!(vault.status(), Ok(VaultState::Locked));
    let signature = held
        .sign_prehash(id, &case.tx.signing_hash())
        .expect("still signs");
    assert_eq!(hex(&case.tx.signed(&signature)), case.raw);
}

#[test]
fn a_locked_vault_holds_no_keys() {
    let mut vault = open_vault();
    let id = stored(&mut vault, &cases()[0].key);
    vault.lock();
    assert_eq!(vault.hold_evm_keys(&[id]).err(), Some(VaultError::Locked));
}

#[test]
fn only_held_keys_sign_and_only_private_key_records_are_held() {
    let mut vault = open_vault();
    let case = cases().remove(0);
    let id = stored(&mut vault, &case.key);
    let other = stored(&mut vault, &cases()[1].key);
    let held = vault.hold_evm_keys(&[id]).expect("holds");
    let hash = case.tx.signing_hash();
    assert_eq!(
        held.sign_prehash(other, &hash).err(),
        Some(VaultError::UnknownSecret)
    );
    let seed = vault
        .put(SecretKind::Seed, SecretBytes::new(vec![7; 32]))
        .expect("stores a seed");
    assert_eq!(
        vault.hold_evm_keys(&[seed]).err(),
        Some(VaultError::WrongSecretKind)
    );
    assert_eq!(
        vault.hold_evm_keys(&[SecretId(999)]).err(),
        Some(VaultError::UnknownSecret)
    );
}

#[test]
fn held_keys_show_nothing_in_debug() {
    let mut vault = open_vault();
    let case = cases().remove(0);
    let id = stored(&mut vault, &case.key);
    let held = vault.hold_evm_keys(&[id]).expect("holds");
    let shown = format!("{held:?}");
    assert_eq!(shown, "HeldEvmKeys(1 keys, <redacted>)");
    assert!(!shown.contains(&case.key[2..10]));
}

#[test]
fn held_keys_sign_every_message_vector_exactly_as_viem() {
    use crate::signer::evm::message::{Message, signature_hex};
    use crate::signer::evm::tests_message::message_vectors;
    let mut vault = open_vault();
    for vector in message_vectors() {
        let id = stored(&mut vault, &vector.key);
        let held = vault.hold_evm_keys(&[id]).expect("holds");
        let message = Message::parse(&vector.text).expect("a message");
        let signature = held.sign_prehash(id, &message.hash()).expect("signs");
        assert_eq!(
            signature_hex(&signature),
            vector.signature,
            "{}",
            vector.name
        );
    }
}
