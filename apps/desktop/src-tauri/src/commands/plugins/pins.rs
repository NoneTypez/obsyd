//! The plugin versions the runs of this process hold (PL02): what each going run of a plugin is pinned to — the
//! plugin, the version's hash and the steps of that version's manifest. A version may be removed from the disk only
//! when it is not the plugin's current one and no going run holds it; a step is judged by the run's own version.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, PoisonError};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Held {
    pub key: String,
    pub hash: String,
    pub steps: Vec<String>,
}

#[derive(Default)]
pub struct PluginPins(Mutex<HashMap<String, Held>>);

impl PluginPins {
    pub fn hold(&self, run: &str, held: Held) {
        self.lock().insert(run.to_owned(), held);
    }

    pub fn release(&self, run: &str) {
        self.lock().remove(run);
    }

    pub fn in_use(&self, key: &str, hash: &str) -> bool {
        self.lock()
            .values()
            .any(|held| held.key == key && held.hash == hash)
    }

    /// The steps of the version a going run holds; none for a run no runner of this process carries out.
    pub fn steps(&self, run: &str) -> Option<Vec<String>> {
        self.lock().get(run).map(|held| held.steps.clone())
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<String, Held>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}
