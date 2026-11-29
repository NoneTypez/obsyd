//! K02 end to end: the vault on the real encrypted database in a scratch folder.
//! Acceptance 1: the stock SQLite cannot open the file. Every value is fictional.

use std::fs;

use obsyd_core::db::{DbError, NewProfile, Paths, Profiles, SqliteStore};
use obsyd_core::vault::{
    KdfParams, KdfPolicy, ManualClock, PasswordInput, SecretBytes, SecretId, SecretKind, Vault,
    VaultError, VaultState,
};
use rusqlite::Connection;

mod common;
use common::{PLAIN_HEADER, Scratch, StockReader, contains};

const PASSWORD: &str = "fictional-pass-1234";
const SECRET: &[u8] = b"fictional-secret-0001";
const LABEL: &str = "fictional-profile-label-0001";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

type TestVault = Vault<SqliteStore, ManualClock>;

fn vault_in(scratch: &Scratch) -> (TestVault, Profiles) {
    let store = SqliteStore::new(Paths::in_dir(&scratch.file("")));
    let profiles = Profiles::new(store.database());
    let policy = KdfPolicy::new(CHEAP, CHEAP);
    (
        Vault::new(store, ManualClock::new(1_000_000), policy),
        profiles,
    )
}

fn paths(scratch: &Scratch) -> Paths {
    Paths::in_dir(&scratch.file(""))
}

/// Creates the vault and fills it: one secret and one profile.
fn filled(scratch: &Scratch) -> (TestVault, Profiles, SecretId) {
    let (mut vault, profiles) = vault_in(scratch);
    vault.create(&password(PASSWORD)).expect("creates");
    let id = vault
        .put(SecretKind::PrivateKey, SecretBytes::new(SECRET.to_vec()))
        .expect("stores");
    profiles
        .create(NewProfile {
            label: LABEL.to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile");
    (vault, profiles, id)
}

#[test]
fn the_stock_sqlite_cannot_open_the_database_of_the_vault() {
    let scratch = Scratch::new();
    let (mut vault, _, _) = filled(&scratch);
    vault.lock();
    let Paths { database, keys, .. } = paths(&scratch);

    let reader = StockReader::find();
    let (ok, printed) = reader.query(&database, "SELECT name FROM sqlite_master");
    assert!(!ok, "the stock SQLite opened the database: {printed}");
    assert!(printed.contains("file is not a database"), "{printed}");

    let file = fs::read(&database).expect("reads the database");
    assert!(file.len() >= 4096 && !file.starts_with(PLAIN_HEADER));
    for visible in [
        LABEL.as_bytes(),
        SECRET,
        b"profiles",
        b"wallets",
        b"CREATE TABLE",
    ] {
        assert!(!contains(&file, visible), "the file shows {visible:?}");
    }
    let key_file = fs::read(&keys).expect("reads the key file");
    assert!(!contains(&key_file, SECRET) && !contains(&key_file, PASSWORD.as_bytes()));
    println!(
        "stock reader: {}; answer: {}",
        reader.name(),
        printed.trim()
    );
}

#[test]
fn the_same_check_reads_a_plain_database_so_the_refusal_means_something() {
    let scratch = Scratch::new();
    let plain = scratch.file("plain.db");
    let conn = Connection::open(&plain).expect("opens");
    conn.execute_batch(
        "CREATE TABLE spike (note TEXT); INSERT INTO spike VALUES ('fictional-note')",
    )
    .expect("fills");
    conn.close().expect("closes");
    let (ok, printed) = StockReader::find().query(&plain, "SELECT note FROM spike");
    assert!(ok && printed.contains("fictional-note"), "{printed}");
}

#[test]
fn the_file_opens_with_no_key_or_a_wrong_key_for_nobody() {
    let scratch = Scratch::new();
    let (mut vault, _, _) = filled(&scratch);
    vault.lock();
    let database = paths(&scratch).database;
    let attempt = |key: Option<&str>| {
        let conn = Connection::open(&database).expect("opens the file");
        if let Some(key) = key {
            conn.pragma_update(None, "key", key).expect("sets the key");
        }
        conn.query_row("SELECT count(*) FROM sqlite_master", [], |row| {
            row.get::<_, i64>(0)
        })
    };
    assert!(attempt(None).is_err());
    assert!(attempt(Some(PASSWORD)).is_err());
    assert!(attempt(Some(&format!("x'{}'", "ab".repeat(32)))).is_err());
}

#[test]
fn data_and_secrets_come_back_after_a_restart() {
    let scratch = Scratch::new();
    let (mut vault, _, id) = filled(&scratch);
    vault.lock();
    drop(vault);

    let (mut again, profiles) = vault_in(&scratch);
    assert_eq!(again.status(), Ok(VaultState::Locked));
    assert_eq!(profiles.list().map(|p| p.len()), Err(DbError::Closed));
    assert_eq!(
        again.unlock(&password("fictional-pass-9999")),
        Err(VaultError::WrongPassword)
    );
    again.unlock(&password(PASSWORD)).expect("unlocks");
    let stored = profiles.list().expect("lists");
    assert_eq!(stored.len(), 1);
    assert_eq!(stored[0].label, LABEL);
    let shown = again.reveal(id, &password(PASSWORD)).expect("reveals");
    assert_eq!(shown.value.expose(), SECRET);
}

#[test]
fn locking_closes_the_database_and_stops_the_repositories() {
    let scratch = Scratch::new();
    let (mut vault, profiles, _) = filled(&scratch);
    assert_eq!(profiles.list().map(|p| p.len()), Ok(1));
    vault.lock();
    assert_eq!(profiles.list().map(|p| p.len()), Err(DbError::Closed));
    vault.unlock(&password(PASSWORD)).expect("unlocks");
    assert_eq!(profiles.list().map(|p| p.len()), Ok(1));
}

#[test]
fn a_lost_key_file_makes_the_database_useless_and_a_new_vault_starts_clean() {
    let scratch = Scratch::new();
    let (mut vault, _, _) = filled(&scratch);
    vault.lock();
    drop(vault);
    fs::remove_file(paths(&scratch).keys).expect("removes the key file");

    let (mut fresh, profiles) = vault_in(&scratch);
    assert_eq!(fresh.status(), Ok(VaultState::Uninitialized));
    fresh
        .create(&password(PASSWORD))
        .expect("creates over the orphan");
    assert_eq!(profiles.list().map(|p| p.len()), Ok(0));
}
