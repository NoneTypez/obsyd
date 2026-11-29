//! The token of a profile account (PL07): a Discord or GitHub account keeps a token as a `ServiceApiKey` record (P04);
//! it leaves the vault only for one request of a plugin to that service's own host (a class 2 secret, ADR 0011).
//! Every value is fictional.

use super::super::*;

const PASSWORD: &str = "fictional-pass-1234";
const TOKEN: &str = "fictional-token-7a1c";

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

fn stored(vault: &mut Vault<MemoryStore, ManualClock>, kind: SecretKind) -> SecretId {
    vault
        .put(kind, SecretBytes::new(TOKEN.as_bytes().to_vec()))
        .expect("stores")
}

#[test]
fn a_service_token_is_read_back_for_one_request() {
    let mut vault = open_vault();
    let id = stored(&mut vault, SecretKind::ServiceApiKey);
    assert_eq!(vault.account_token(id).expect("reads").as_str(), TOKEN);
}

#[test]
fn a_password_or_a_key_is_never_given_out_as_a_token() {
    let mut vault = open_vault();
    for kind in [
        SecretKind::AccountPassword,
        SecretKind::ProxyPassword,
        SecretKind::PrivateKey,
    ] {
        let id = stored(&mut vault, kind);
        assert!(matches!(
            vault.account_token(id),
            Err(VaultError::WrongSecretKind)
        ));
    }
}

#[test]
fn a_locked_vault_gives_no_token() {
    let mut vault = open_vault();
    let id = stored(&mut vault, SecretKind::ServiceApiKey);
    vault.lock();
    assert!(vault.account_token(id).is_err());
}

/// PL03: the password of an account (`AccountPassword`, P04) leaves the vault only to be typed by the host into a page
/// of the service's own host.
#[test]
fn an_account_password_is_read_back_for_one_page_and_nothing_else_is() {
    let mut vault = open_vault();
    let id = stored(&mut vault, SecretKind::AccountPassword);
    assert_eq!(vault.account_password(id).expect("reads").as_str(), TOKEN);
    for kind in [
        SecretKind::ServiceApiKey,
        SecretKind::ProxyPassword,
        SecretKind::PrivateKey,
    ] {
        let other = stored(&mut vault, kind);
        assert!(matches!(
            vault.account_password(other),
            Err(VaultError::WrongSecretKind)
        ));
    }
    vault.lock();
    assert!(vault.account_password(id).is_err());
}
