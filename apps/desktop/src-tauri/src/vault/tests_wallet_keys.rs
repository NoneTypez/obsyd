//! A wallet key shown and deleted (W05, ADR 0046): the key leaves as 64 hex digits only after the password, it
//! stays visible 30 seconds, and a deleted record is gone. Key 1 is the curve's smallest key; it belongs to nobody.

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

fn open_vault() -> (Vault<MemoryStore, ManualClock>, ManualClock) {
    let clock = ManualClock::new(1_000_000);
    let mut vault = Vault::new(
        MemoryStore::new(),
        clock.clone(),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    vault
        .create(&PasswordInput::new(PASSWORD.to_owned()))
        .expect("creates");
    (vault, clock)
}

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

fn key_one() -> String {
    format!("{:064x}", 1)
}

fn stored_key_one(vault: &mut Vault<MemoryStore, ManualClock>) -> SecretId {
    let key = EvmKey::parse(&key_one()).expect("valid");
    vault.put_evm_key(key).expect("stores")
}

#[test]
fn an_evm_key_is_shown_as_64_hex_digits_after_the_password() {
    let (mut vault, _) = open_vault();
    let id = stored_key_one(&mut vault);
    let wrong = vault.reveal_evm_key(id, &password("fictional-pass-9999"));
    assert_eq!(wrong.err(), Some(VaultError::WrongPassword));
    let shown = vault
        .reveal_evm_key(id, &password(PASSWORD))
        .expect("shows");
    assert_eq!(shown.value.as_str(), key_one());
    assert_eq!(shown.hide_after_ms, 30_000);
}

#[test]
fn a_private_key_stays_visible_30_seconds_and_an_api_secret_20() {
    let (mut vault, clock) = open_vault();
    let id = stored_key_one(&mut vault);
    vault.take_events();
    vault
        .reveal_evm_key(id, &password(PASSWORD))
        .expect("shows");
    clock.advance_ms(29_999);
    assert_eq!(vault.tick(), vec![]);
    clock.advance_ms(1);
    assert_eq!(vault.tick(), vec![VaultEvent::RevealExpired(id)]);
    let api = vault
        .put(
            SecretKind::ExchangeApiSecret,
            SecretBytes::new(b"fictional-api-secret".to_vec()),
        )
        .expect("stores");
    let shown = vault.reveal(api, &password(PASSWORD)).expect("reveals");
    assert_eq!(shown.hide_after_ms, 20_000);
}

#[test]
fn only_a_private_key_record_is_shown_as_an_evm_key() {
    let (mut vault, _) = open_vault();
    let seed = vault
        .put(SecretKind::Seed, SecretBytes::new(vec![7; 32]))
        .expect("stores");
    let shown = vault.reveal_evm_key(seed, &password(PASSWORD));
    assert_eq!(shown.err(), Some(VaultError::WrongSecretKind));
    let locked = {
        let id = stored_key_one(&mut vault);
        vault.lock();
        vault.reveal_evm_key(id, &password(PASSWORD)).err()
    };
    assert_eq!(locked, Some(VaultError::Locked));
}

#[test]
fn a_deleted_record_is_gone_and_a_second_delete_finds_nothing() {
    let (mut vault, _) = open_vault();
    let id = stored_key_one(&mut vault);
    vault.delete_secret(id).expect("deletes");
    assert!(!vault.store_mut().records_mut().contains_key(&id));
    assert_eq!(
        vault.reveal(id, &password(PASSWORD)).err(),
        Some(VaultError::UnknownSecret)
    );
    assert_eq!(vault.delete_secret(id), Err(VaultError::UnknownSecret));
    vault.lock();
    assert_eq!(vault.delete_secret(id), Err(VaultError::Locked));
}
