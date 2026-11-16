//! The vault as the application uses it: the production key derivation, a manual clock, no real waiting.

use obsyd_core::vault::{
    KdfPolicy, ManualClock, MemoryStore, PasswordInput, SecretBytes, SecretKind, Vault, VaultError,
    VaultEvent, VaultState,
};

const PASSWORD: &str = "fictional-pass-1234";
const SECRET: &[u8] = b"fictional-secret-0001";

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

#[test]
fn the_whole_life_of_a_vault_under_the_production_key_derivation() {
    let clock = ManualClock::new(1_000_000);
    let mut vault = Vault::new(MemoryStore::new(), clock.clone(), KdfPolicy::production());
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));

    vault.create(&password(PASSWORD)).expect("creates");
    let id = vault
        .put(SecretKind::PrivateKey, SecretBytes::new(SECRET.to_vec()))
        .expect("stores");

    clock.advance_ms(15 * 60_000);
    assert!(
        vault
            .tick()
            .contains(&VaultEvent::StateChanged(VaultState::Locked))
    );
    assert_eq!(
        vault.reveal(id, &password(PASSWORD)).map(|_| ()),
        Err(VaultError::Locked)
    );

    assert_eq!(
        vault.unlock(&password("fictional-pass-9999")),
        Err(VaultError::WrongPassword)
    );
    vault.unlock(&password(PASSWORD)).expect("unlocks");

    let shown = vault.reveal(id, &password(PASSWORD)).expect("reveals");
    assert_eq!(shown.value.expose(), SECRET);
    assert_eq!(shown.hide_after_ms, 20_000);
    clock.advance_ms(20_000);
    assert!(vault.tick().contains(&VaultEvent::RevealExpired(id)));
}
