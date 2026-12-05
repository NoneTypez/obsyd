//! A vault handle on a real database in a scratch folder, for the command tests.

use std::ops::Deref;

use super::{AppVault, VaultHandle};
use crate::db::test_support::TempDir;
use crate::db::{Paths, SqliteStore};
use crate::vault::{KdfParams, KdfPolicy, PasswordInput, SystemClock, Vault};

pub const PASSWORD: &str = "fictional-pass-1234";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

/// The handle and the scratch folder that disappears with it.
pub struct Fixture(VaultHandle, TempDir);

impl Fixture {
    /// The folder with `obsyd.db` and `vault.keys`.
    pub fn dir(&self) -> &std::path::Path {
        self.1.path()
    }

    /// A restart of the application: this vault and its connection are dropped, a new one is built on the same
    /// files and unlocked with the same password.
    pub fn restarted(self) -> Fixture {
        let Fixture(old, dir) = self;
        drop(old);
        let again = Fixture(VaultHandle::new(vault_in(dir.path())), dir);
        again
            .call(|v| v.unlock(&PasswordInput::new(PASSWORD.to_owned())))
            .0
            .expect("unlocks");
        again
    }
}

fn vault_in(dir: &std::path::Path) -> AppVault {
    let policy = KdfPolicy::new(CHEAP, CHEAP);
    Vault::new(SqliteStore::new(Paths::in_dir(dir)), SystemClock, policy)
}

impl Deref for Fixture {
    type Target = VaultHandle;

    fn deref(&self) -> &VaultHandle {
        &self.0
    }
}

pub fn handle() -> Fixture {
    let dir = TempDir::new();
    Fixture(VaultHandle::new(vault_in(dir.path())), dir)
}

pub fn opened() -> Fixture {
    let handle = handle();
    handle
        .call(|v| v.create(&PasswordInput::new(PASSWORD.to_owned())))
        .0
        .expect("creates");
    handle
}
