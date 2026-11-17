//! The vault commands (K01). `reveal_secret` is the only command that returns a secret; every other
//! type here carries public data only. The interface learns about locking from events, never from a secret.

use std::fmt;
use std::sync::{Mutex, PoisonError};

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_specta::Event;

use crate::db::SqliteStore;
use crate::vault::{
    AutoLockMinutes, PasswordInput, SecretId, SystemClock, Vault, VaultError, VaultEvent,
    VaultState,
};

/// The vault of the application, on the encrypted database (K02).
pub type AppVault = Vault<SqliteStore, SystemClock>;

/// The managed state of the application: the one vault behind a lock.
pub struct VaultHandle(Mutex<AppVault>);

impl VaultHandle {
    pub fn new(vault: AppVault) -> Self {
        Self(Mutex::new(vault))
    }

    /// Runs one operation, then collects the events it caused. The vault stays usable after a panic elsewhere.
    pub fn call<T>(
        &self,
        operation: impl FnOnce(&mut AppVault) -> Result<T, VaultError>,
    ) -> (Result<T, VaultError>, Vec<VaultEvent>) {
        let mut vault = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let result = operation(&mut vault);
        (result, vault.take_events())
    }

    /// The once-a-second tick of the background thread.
    pub fn tick(&self) -> Vec<VaultEvent> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).tick()
    }
}

/// What the interface may know about the vault.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    pub state: VaultState,
    pub auto_lock_minutes: u32,
}

/// The one place where a secret leaves the core: shown for `hide_after_ms`, then the interface drops it.
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RevealedSecret {
    pub value: String,
    pub hide_after_ms: u32,
}

impl fmt::Debug for RevealedSecret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("RevealedSecret")
            .field("value", &"<redacted>")
            .field("hide_after_ms", &self.hide_after_ms)
            .finish()
    }
}

#[derive(Debug, Clone, Copy, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct VaultStateChanged {
    pub state: VaultState,
}

/// A revealed secret must be hidden now (its time ran out, or the vault locked). Carries the id only.
#[derive(Debug, Clone, Copy, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct RevealExpired {
    pub id: u32,
}

fn status_of(vault: &mut AppVault) -> Result<VaultStatus, VaultError> {
    Ok(VaultStatus {
        state: vault.status()?,
        auto_lock_minutes: vault.auto_lock().minutes(),
    })
}

fn reveal_text(
    vault: &mut AppVault,
    id: u32,
    password: String,
) -> Result<RevealedSecret, VaultError> {
    let revealed = vault.reveal(SecretId(id), &PasswordInput::new(password))?;
    let value = std::str::from_utf8(revealed.value.expose())
        .map_err(|_| VaultError::NotDisplayable)?
        .to_owned();
    Ok(RevealedSecret {
        value,
        hide_after_ms: revealed.hide_after_ms,
    })
}

/// A failed emit is dropped on purpose: the state is already right and the next tick repeats nothing,
/// but the interface asks `vault_status` when it opens.
pub(crate) fn emit_events(app: &AppHandle, events: Vec<VaultEvent>) {
    for event in events {
        let _ = match event {
            VaultEvent::StateChanged(state) => VaultStateChanged { state }.emit(app),
            VaultEvent::RevealExpired(id) => RevealExpired { id: id.0 }.emit(app),
        };
    }
}

/// Starts the thread that locks an idle vault and hides reveals that ran out.
pub fn spawn_ticker(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let events = app.state::<VaultHandle>().tick();
            emit_events(&app, events);
        }
    });
}

#[tauri::command]
#[specta::specta]
pub async fn vault_status(vault: State<'_, VaultHandle>) -> Result<VaultStatus, VaultError> {
    vault.call(status_of).0
}

#[tauri::command]
#[specta::specta]
pub async fn create_vault(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    password: String,
) -> Result<(), VaultError> {
    let (result, events) = vault.call(|v| v.create(&PasswordInput::new(password)));
    emit_events(&app, events);
    result
}

#[tauri::command]
#[specta::specta]
pub async fn unlock(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    password: String,
) -> Result<(), VaultError> {
    let (result, events) = vault.call(|v| v.unlock(&PasswordInput::new(password)));
    emit_events(&app, events);
    result
}

#[tauri::command]
#[specta::specta]
pub async fn lock(app: AppHandle, vault: State<'_, VaultHandle>) -> Result<(), VaultError> {
    let (result, events) = vault.call(|v| {
        v.lock();
        Ok(())
    });
    emit_events(&app, events);
    result
}

/// The interface calls it on user input: restarts the idle timer.
#[tauri::command]
#[specta::specta]
pub async fn touch_activity(vault: State<'_, VaultHandle>) -> Result<(), VaultError> {
    vault.call(|v| v.touch()).0
}

#[tauri::command]
#[specta::specta]
pub async fn set_auto_lock_minutes(
    vault: State<'_, VaultHandle>,
    minutes: u32,
) -> Result<(), VaultError> {
    vault
        .call(|v| v.set_auto_lock(AutoLockMinutes::new(minutes)?))
        .0
}

/// Shows a secret after the password is entered again. The only command that returns a secret.
#[tauri::command]
#[specta::specta]
pub async fn reveal_secret(
    vault: State<'_, VaultHandle>,
    id: u32,
    password: String,
) -> Result<RevealedSecret, VaultError> {
    vault.call(|v| reveal_text(v, id, password)).0
}

#[cfg(test)]
mod tests {
    use std::ops::Deref;

    use super::*;
    use crate::db::Paths;
    use crate::db::test_support::TempDir;
    use crate::vault::{KdfParams, KdfPolicy, SecretBytes, SecretKind};

    const PASSWORD: &str = "fictional-pass-1234";
    const CHEAP: KdfParams = KdfParams {
        memory_kib: 64,
        iterations: 1,
        lanes: 1,
    };

    /// A handle on a real database in a scratch folder that disappears with it.
    struct Fixture(VaultHandle, #[allow(dead_code)] TempDir);

    impl Deref for Fixture {
        type Target = VaultHandle;

        fn deref(&self) -> &VaultHandle {
            &self.0
        }
    }

    fn handle() -> Fixture {
        let dir = TempDir::new();
        let policy = KdfPolicy::new(CHEAP, CHEAP);
        let store = SqliteStore::new(Paths::in_dir(dir.path()));
        Fixture(
            VaultHandle::new(Vault::new(store, SystemClock, policy)),
            dir,
        )
    }

    fn opened() -> Fixture {
        let handle = handle();
        handle
            .call(|v| v.create(&PasswordInput::new(PASSWORD.to_owned())))
            .0
            .expect("creates");
        handle
    }

    #[test]
    fn the_status_names_the_state_and_the_auto_lock_time() {
        let handle = handle();
        let (status, _) = handle.call(status_of);
        assert_eq!(
            status,
            Ok(VaultStatus {
                state: VaultState::Uninitialized,
                auto_lock_minutes: 15
            })
        );
        let handle = opened();
        assert_eq!(
            handle.call(status_of).0.map(|s| s.state),
            Ok(VaultState::Unlocked)
        );
    }

    #[test]
    fn a_call_returns_the_events_it_caused_exactly_once() {
        let handle = handle();
        let (result, events) = handle.call(|v| v.create(&PasswordInput::new(PASSWORD.to_owned())));
        assert_eq!(result, Ok(()));
        assert_eq!(events, vec![VaultEvent::StateChanged(VaultState::Unlocked)]);
        assert_eq!(handle.tick(), vec![]);
    }

    #[test]
    fn reveal_secret_returns_the_text_and_the_hide_time_after_the_password() {
        let handle = opened();
        let (id, _) = handle.call(|v| {
            v.put(
                SecretKind::ServiceApiKey,
                SecretBytes::new(b"fictional-secret-0001".to_vec()),
            )
        });
        let id = id.expect("stores").0;
        let shown = handle
            .call(|v| reveal_text(v, id, PASSWORD.to_owned()))
            .0
            .expect("reveals");
        assert_eq!(shown.value, "fictional-secret-0001");
        assert_eq!(shown.hide_after_ms, 20_000);
        let wrong = handle
            .call(|v| reveal_text(v, id, "fictional-pass-9999".to_owned()))
            .0;
        assert_eq!(wrong.map(|_| ()), Err(VaultError::WrongPassword));
    }

    #[test]
    fn a_secret_that_is_not_text_is_not_shown() {
        let handle = opened();
        let id = handle
            .call(|v| {
                v.put(
                    SecretKind::PrivateKey,
                    SecretBytes::new(vec![0xff, 0xfe, 0xfd]),
                )
            })
            .0
            .expect("stores")
            .0;
        let result = handle.call(|v| reveal_text(v, id, PASSWORD.to_owned())).0;
        assert_eq!(result.map(|_| ()), Err(VaultError::NotDisplayable));
    }

    #[test]
    fn a_revealed_secret_does_not_print_its_value() {
        let shown = RevealedSecret {
            value: "fictional-secret-0001".to_owned(),
            hide_after_ms: 20_000,
        };
        assert!(!format!("{shown:?}{shown:#?}").contains("fictional"));
    }

    #[test]
    fn the_auto_lock_time_is_checked_at_the_command_boundary() {
        let handle = opened();
        let too_short = handle.call(|v| v.set_auto_lock(AutoLockMinutes::new(1)?)).0;
        assert_eq!(too_short, Err(VaultError::AutoLockOutOfRange));
        let ok = handle
            .call(|v| v.set_auto_lock(AutoLockMinutes::new(30)?))
            .0;
        assert_eq!(ok, Ok(()));
        assert_eq!(
            handle.call(status_of).0.map(|s| s.auto_lock_minutes),
            Ok(30)
        );
    }

    #[test]
    fn event_payloads_carry_a_state_or_an_id_and_nothing_else() {
        let _ = SecretId(1);
        assert_eq!(
            format!("{:?}", RevealExpired { id: 7 }),
            "RevealExpired { id: 7 }"
        );
        assert_eq!(
            format!(
                "{:?}",
                VaultStateChanged {
                    state: VaultState::Locked
                }
            ),
            "VaultStateChanged { state: Locked }"
        );
    }
}
