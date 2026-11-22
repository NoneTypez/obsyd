//! The export pass (O01, ADR 0033 item 6): a secret leaves for a CSV file only after the master password again.
//! All values are fictional.

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const KEY: &[u8] = b"fictional-private-key-0001";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};
const WALLET_KINDS: &[SecretKind] = &[SecretKind::PrivateKey, SecretKind::Seed];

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

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

#[test]
fn a_wrong_password_gives_no_pass() {
    let mut vault = open_vault();
    assert_eq!(
        vault.confirm_export(&password("not-the-pass-99")).err(),
        Some(VaultError::WrongPassword)
    );
}

#[test]
fn a_locked_vault_gives_no_pass() {
    let mut vault = open_vault();
    vault.lock();
    assert_eq!(
        vault.confirm_export(&password(PASSWORD)).err(),
        Some(VaultError::Locked)
    );
}

#[test]
fn with_the_pass_a_wallet_key_comes_out_whole() {
    let mut vault = open_vault();
    let id = vault
        .put(SecretKind::PrivateKey, SecretBytes::new(KEY.to_vec()))
        .expect("stores");
    let pass = vault
        .confirm_export(&password(PASSWORD))
        .expect("the password is right");
    let value = vault
        .export_secret(&pass, id, ExportPart::Text(WALLET_KINDS))
        .expect("exports");
    assert_eq!(value.as_ref().map(SecretBytes::expose), Some(KEY));
}

#[test]
fn a_record_of_another_kind_is_refused() {
    let mut vault = open_vault();
    let id = vault
        .put(
            SecretKind::AccountPassword,
            SecretBytes::new(b"fictional-acc-pw".to_vec()),
        )
        .expect("stores");
    let pass = vault
        .confirm_export(&password(PASSWORD))
        .expect("the password is right");
    assert_eq!(
        vault
            .export_secret(&pass, id, ExportPart::Text(WALLET_KINDS))
            .err(),
        Some(VaultError::WrongSecretKind)
    );
    assert_eq!(
        vault
            .export_secret(&pass, id, ExportPart::ExchangeSecret)
            .err(),
        Some(VaultError::WrongSecretKind)
    );
}

#[test]
fn an_exchange_record_gives_its_secret_and_its_passphrase_apart() {
    let mut vault = open_vault();
    let with = vault
        .put_exchange_credentials(
            "fictional-key-01",
            SecretBytes::new(b"fictional-hmac-01".to_vec()),
            Some(SecretBytes::new(b"fictional-phrase".to_vec())),
        )
        .expect("stores");
    let without = vault
        .put_exchange_credentials(
            "fictional-key-02",
            SecretBytes::new(b"fictional-hmac-02".to_vec()),
            None,
        )
        .expect("stores");
    let pass = vault
        .confirm_export(&password(PASSWORD))
        .expect("the password is right");
    let secret = vault
        .export_secret(&pass, with, ExportPart::ExchangeSecret)
        .expect("exports");
    let phrase = vault
        .export_secret(&pass, with, ExportPart::ExchangePassphrase)
        .expect("exports");
    let none = vault
        .export_secret(&pass, without, ExportPart::ExchangePassphrase)
        .expect("exports");
    let key = vault
        .export_secret(&pass, without, ExportPart::ExchangeApiKey)
        .expect("exports");
    assert_eq!(
        key.as_ref().map(SecretBytes::expose),
        Some(&b"fictional-key-02"[..])
    );
    assert_eq!(
        secret.as_ref().map(SecretBytes::expose),
        Some(&b"fictional-hmac-01"[..])
    );
    assert_eq!(
        phrase.as_ref().map(SecretBytes::expose),
        Some(&b"fictional-phrase"[..])
    );
    assert!(none.is_none());
}

#[test]
fn an_unknown_secret_and_a_vault_locked_after_the_pass_are_refused() {
    let mut vault = open_vault();
    let pass = vault
        .confirm_export(&password(PASSWORD))
        .expect("the password is right");
    assert_eq!(
        vault
            .export_secret(&pass, SecretId(999), ExportPart::Text(WALLET_KINDS))
            .err(),
        Some(VaultError::UnknownSecret)
    );
    vault.lock();
    assert_eq!(
        vault
            .export_secret(&pass, SecretId(1), ExportPart::Text(WALLET_KINDS))
            .err(),
        Some(VaultError::Locked)
    );
}

#[test]
fn the_pass_prints_nothing_but_its_name() {
    let mut vault = open_vault();
    let pass = vault
        .confirm_export(&password(PASSWORD))
        .expect("the password is right");
    assert_eq!(format!("{pass:?}"), "ExportPass");
}
