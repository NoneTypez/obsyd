//! The runs of the running application (RN01a, ADR 0051): `sign_request` from the sidecar signs with the book of
//! this process outside the vault lock; a watch stops runs whose time is up and writes what waited while the
//! vault was locked; after an unlock, runs of an earlier process become `interrupted`.

use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use super::CachedPricing;
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;
use crate::db::Database;
use crate::runs::{RunBook, RunSigningHandler, TrialBook, TrialEstimateHandler};
use crate::vault::{Clock, SystemClock};

/// How often the watch looks for runs whose time is up.
const WATCH_EVERY: Duration = Duration::from_secs(30);

/// The handle of the database: it stays the same across locks, and refuses every call while the vault is locked.
fn database(app: &AppHandle) -> Database {
    let (database, events) = app
        .state::<VaultHandle>()
        .call(|vault| Ok(vault.store_mut().database()));
    emit_events(app, events);
    database.unwrap_or_default()
}

pub fn run_signing_handler(app: AppHandle) -> RunSigningHandler {
    RunSigningHandler::new(move |request| {
        let database = database(&app);
        let now = SystemClock.now_ms();
        let pricing = CachedPricing::new(database.clone(), now);
        app.state::<RunBook>()
            .sign(&database, &pricing, &request, now)
    })
}

/// `estimate_request` of a trial (RN03b): the same checks as a signature, against the trial of this process.
pub fn trial_estimate_handler(app: AppHandle) -> TrialEstimateHandler {
    TrialEstimateHandler::new(move |request| {
        let database = database(&app);
        let pricing = CachedPricing::new(database, SystemClock.now_ms());
        app.state::<TrialBook>().estimate(&pricing, &request)
    })
}

/// After an unlock: what waited is written and runs of an earlier process are marked `interrupted`.
pub fn recover_runs(app: &AppHandle) {
    let database = database(app);
    app.state::<RunBook>()
        .recover(&database, SystemClock.now_ms());
}

pub fn spawn_run_watch(app: AppHandle) {
    let started = thread::Builder::new()
        .name("obsyd-run-watch".to_owned())
        .spawn(move || {
            loop {
                thread::sleep(WATCH_EVERY);
                let database = database(&app);
                let book = app.state::<RunBook>();
                book.expire_due(&database, SystemClock.now_ms());
                book.flush(&database);
            }
        });
    drop(started);
}
