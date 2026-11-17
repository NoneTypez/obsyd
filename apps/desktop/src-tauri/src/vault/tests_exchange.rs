//! Exchange signing as an operation of the vault (T00f, ADR 0028): the HMAC is computed here and only the
//! signature leaves; the passphrase leaves only towards the signer. All keys are fictional.

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const EXCHANGE_SECRET: &[u8] = b"fictional-exchange-secret-0001";
const PASSPHRASE: &[u8] = b"fictional-passphrase-01";
const MESSAGE: &[u8] = b"timestamp=1700000000000&recvWindow=5000";
/// HMAC-SHA256(EXCHANGE_SECRET, MESSAGE), computed independently with Python `hmac`.
const EXPECTED_HEX: &str = "875c194ff17f36ebf4086994acdaee18c7b75b986de04596a1feccdc3b646d2a";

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

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn store_credentials(vault: &mut Vault<MemoryStore, ManualClock>, passphrase: bool) -> SecretId {
    vault
        .put_exchange_credentials(
            SecretBytes::new(EXCHANGE_SECRET.to_vec()),
            passphrase.then(|| SecretBytes::new(PASSPHRASE.to_vec())),
        )
        .expect("stores")
}

#[test]
fn the_vault_signs_with_the_exchange_secret_and_returns_only_the_signature() {
    let mut vault = open_vault();
    let id = store_credentials(&mut vault, false);
    let signature = vault.exchange_mac(id, MESSAGE).expect("signs");
    assert_eq!(hex(&signature), EXPECTED_HEX);
}

#[test]
fn a_passphrase_does_not_change_the_signature_and_comes_back_for_the_signer() {
    let mut vault = open_vault();
    let id = store_credentials(&mut vault, true);
    assert_eq!(
        hex(&vault.exchange_mac(id, MESSAGE).expect("signs")),
        EXPECTED_HEX
    );
    let passphrase = vault.exchange_passphrase(id).expect("reads");
    assert_eq!(passphrase.expect("present").expose(), PASSPHRASE);
    let without = store_credentials(&mut vault, false);
    assert!(vault.exchange_passphrase(without).expect("reads").is_none());
}

#[test]
fn a_secret_of_another_kind_cannot_sign_or_give_a_passphrase() {
    let mut vault = open_vault();
    let wallet_key = vault
        .put(
            SecretKind::PrivateKey,
            SecretBytes::new(EXCHANGE_SECRET.to_vec()),
        )
        .expect("stores");
    assert_eq!(
        vault.exchange_mac(wallet_key, MESSAGE).map(|_| ()),
        Err(VaultError::WrongSecretKind)
    );
    assert_eq!(
        vault.exchange_passphrase(wallet_key).map(|_| ()),
        Err(VaultError::WrongSecretKind)
    );
}

#[test]
fn signing_needs_an_unlocked_vault_and_a_known_secret() {
    let mut vault = open_vault();
    let id = store_credentials(&mut vault, true);
    assert_eq!(
        vault.exchange_mac(SecretId(9_999), MESSAGE).map(|_| ()),
        Err(VaultError::UnknownSecret)
    );
    vault.lock();
    assert_eq!(
        vault.exchange_mac(id, MESSAGE).map(|_| ()),
        Err(VaultError::Locked)
    );
    assert_eq!(
        vault.exchange_passphrase(id).map(|_| ()),
        Err(VaultError::Locked)
    );
}

#[test]
fn an_exchange_record_that_is_not_in_the_credentials_format_is_corrupt() {
    let mut vault = open_vault();
    let raw = vault
        .put(SecretKind::ExchangeApiSecret, SecretBytes::new(vec![9, 9]))
        .expect("stores");
    assert_eq!(
        vault.exchange_mac(raw, MESSAGE).map(|_| ()),
        Err(VaultError::Corrupt)
    );
}

#[test]
fn the_record_format_round_trips_and_rejects_trailing_or_missing_bytes() {
    let secret = SecretBytes::new(EXCHANGE_SECRET.to_vec());
    let passphrase = SecretBytes::new(PASSPHRASE.to_vec());
    let packed = mac::pack_credentials(&secret, Some(&passphrase));
    let unpacked = mac::unpack_credentials(packed.expose()).expect("unpacks");
    assert_eq!(unpacked.secret.expose(), EXCHANGE_SECRET);
    assert_eq!(unpacked.passphrase.expect("present").expose(), PASSPHRASE);
    let mut longer = packed.expose().to_vec();
    longer.push(0);
    assert!(mac::unpack_credentials(&longer).is_none());
    assert!(mac::unpack_credentials(&packed.expose()[..packed.len() - 1]).is_none());
    assert!(mac::unpack_credentials(&[]).is_none());
}
