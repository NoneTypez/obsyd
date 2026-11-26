//! The password of a proxy (P05, ADR 0072): stored as its own record kind and read back only for one check of that
//! proxy through the sidecar (a class 2 secret, ADR 0011). Every value is fictional.

use super::super::*;

const PASSWORD: &str = "fictional-pass-1234";
const PROXY_PASSWORD: &str = "fictional-proxy-pass-14";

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

#[test]
fn a_proxy_password_is_stored_and_read_back_for_a_check() {
    let mut vault = open_vault();
    let id = vault
        .put_proxy_password(SecretBytes::new(PROXY_PASSWORD.as_bytes().to_vec()))
        .expect("stores");
    assert_eq!(
        vault.proxy_password(id).expect("reads").as_str(),
        PROXY_PASSWORD
    );
}

#[test]
fn a_record_of_another_kind_is_not_given_out_as_a_proxy_password() {
    let mut vault = open_vault();
    let id = vault
        .put(
            SecretKind::AccountPassword,
            SecretBytes::new(PROXY_PASSWORD.as_bytes().to_vec()),
        )
        .expect("stores");
    assert!(matches!(
        vault.proxy_password(id),
        Err(VaultError::WrongSecretKind)
    ));
}

#[test]
fn a_locked_vault_gives_no_proxy_password() {
    let mut vault = open_vault();
    let id = vault
        .put_proxy_password(SecretBytes::new(PROXY_PASSWORD.as_bytes().to_vec()))
        .expect("stores");
    vault.lock();
    assert!(matches!(vault.proxy_password(id), Err(VaultError::Locked)));
}
