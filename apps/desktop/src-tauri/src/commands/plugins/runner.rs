//! The runner of a plugin's run (PL02, ADR 0082): the core is the executor. It takes the waiting targets one by one,
//! starts each (`start_item`), has the sidecar run the plugin's pinned version for it (`plugin.run`) and moves the
//! target by how it ended. A watch asks the sidecar to abort the target in flight when the run stops or is paused;
//! a paused target goes back to the queue. A version the run held and that is no longer the plugin's current one goes
//! from the disk when the run ends and no other run holds it.

use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

use serde_json::{Value, json};

use super::install::remove_version;
use super::{Held, PluginError, PluginPins, SHORT_TIMEOUT, SidecarCall, target_of};
use crate::commands::VaultHandle;
use crate::db::{
    Database, InstalledPlugin, ItemStatus, Plugins, RunItem, RunPlugin, Runs, ms_from_iso,
};
use crate::runs::{RunBook, RunError, Word};

/// The step a target starts with when the manifest names none.
pub const RUN_STEP: &str = "run";
const WATCH_EVERY: Duration = Duration::from_millis(250);
/// How much longer than the run's time the core waits for the sidecar's answer about a target.
pub(super) const ANSWER_GRACE_MS: u64 = 30_000;

pub struct PluginRunner<'a> {
    pub vault: &'a VaultHandle,
    pub book: &'a RunBook,
    pub pins: &'a PluginPins,
    pub call: SidecarCall<'a>,
    /// The folder of installed plugins.
    pub root: &'a Path,
    /// The folder of the profiles' browsers (PL03).
    pub browsers: &'a Path,
    pub clock: &'a (dyn Fn() -> u64 + Sync),
}

/// What the run is pinned to, as the runner needs it.
struct Pinned {
    plugin: InstalledPlugin,
    hash: String,
    /// The steps of the pinned version's own manifest (not of a newer one).
    steps: Vec<String>,
    step: Word,
    deadline_ms: u64,
}

/// How one target ended, as the sidecar says.
pub(super) enum Ending {
    Done,
    Failed(Option<String>),
    Stopped,
    Crash,
    /// The plugin cannot run at all (its files are not the pinned hash, its entry has no default function).
    Broken,
    /// The sidecar did not answer.
    Gone,
}

fn database(runner: &PluginRunner<'_>) -> Result<Database, PluginError> {
    let (database, _) = runner.vault.call(|vault| Ok(vault.store_mut().database()));
    database.map_err(|_| PluginError::Locked)
}

/// The steps of the manifest in the version's own folder; none when it cannot be read.
pub fn version_steps(root: &Path, key: &str, hash: &str) -> Option<Vec<String>> {
    let text = fs::read_to_string(root.join(key).join(hash).join("manifest.json")).ok()?;
    let manifest: Value = serde_json::from_str(&text).ok()?;
    let steps = manifest.get("steps").and_then(Value::as_array);
    Some(steps.map_or_else(Vec::new, |steps| {
        steps
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect()
    }))
}

fn pinned(root: &Path, database: &Database, run: &str) -> Result<Pinned, PluginError> {
    let record = Runs::new(database.clone()).get(run)?;
    let RunPlugin {
        plugin_id,
        code_hash,
    } = record.plugin.ok_or(PluginError::NotAPluginRun)?;
    let plugin = Plugins::new(database.clone()).get(&plugin_id)?;
    let deadline_ms = ms_from_iso(&record.deadline).ok_or(PluginError::Storage)?;
    let steps = version_steps(root, &plugin.key, &code_hash).ok_or(PluginError::Storage)?;
    let step = steps
        .first()
        .and_then(|first| Word::parse(first))
        .unwrap_or_else(|| Word::of(RUN_STEP));
    Ok(Pinned {
        plugin,
        hash: code_hash,
        steps,
        step,
        deadline_ms,
    })
}

/// The word of an item's error for a plugin's refusal code.
pub(super) fn error_word(code: Option<&str>) -> Word {
    let word = match code {
        Some("network") => "network",
        Some("proxy") => "proxy",
        Some("limit") => "limit",
        Some("stopped") => "stopped",
        Some("notAllowed" | "hostNotAllowed" | "notRequested") => "refused",
        _ => "other",
    };
    Word::of(word)
}

fn ending_of(reply: &Value) -> Ending {
    let code = reply["code"].as_str().map(str::to_owned);
    match reply["outcome"].as_str() {
        Some("done") => Ending::Done,
        Some("failed") => Ending::Failed(code),
        Some("stopped") => Ending::Stopped,
        Some("broken") => Ending::Broken,
        _ => Ending::Crash,
    }
}

/// Runs a plugin's run to its end; returns once every target ended or the run did.
pub fn run_plugin_with(runner: &PluginRunner<'_>, run: &str) -> Result<(), PluginError> {
    let database = database(runner)?;
    let pinned = pinned(runner.root, &database, run)?;
    let held = Held {
        key: pinned.plugin.key.clone(),
        hash: pinned.hash.clone(),
        steps: pinned.steps.clone(),
    };
    runner.pins.hold(run, held);
    let going = targets(runner, &database, run, &pinned);
    runner.pins.release(run);
    if runner.book.is_active(run) {
        runner.book.complete(&database, run, (runner.clock)());
    }
    let current = Plugins::new(database.clone())
        .get(&pinned.plugin.id)
        .map(|p| p.code_hash);
    let replaced = current.map_or(true, |hash| hash != pinned.hash);
    if replaced && !runner.pins.in_use(&pinned.plugin.key, &pinned.hash) {
        remove_version(runner.call, runner.root, &pinned.plugin.key, &pinned.hash);
    }
    going
}

fn next_waiting(book: &RunBook, run: &str) -> Option<RunItem> {
    book.items_of(run)
        .into_iter()
        .find(|item| item.status == ItemStatus::Queued)
}

fn targets(
    runner: &PluginRunner<'_>,
    database: &Database,
    run: &str,
    pinned: &Pinned,
) -> Result<(), PluginError> {
    let book = runner.book;
    loop {
        let now = (runner.clock)();
        book.expire_due(database, now);
        if !book.is_active(run) {
            return Ok(());
        }
        if book.is_paused(run) {
            thread::sleep(WATCH_EVERY);
            continue;
        }
        let Some(item) = next_waiting(book, run) else {
            return Ok(());
        };
        match book.start_item(database, (run, &item.id), &pinned.step, now) {
            Ok(()) => {}
            Err(RunError::Paused) => continue,
            Err(_) => return Ok(()),
        }
        let ending = run_target(runner, run, &item, pinned);
        if !settle(runner, database, (run, &item.id), ending, pinned) {
            return Ok(());
        }
    }
}

/// The version a target runs: the plugin's key and the pinned hash.
pub(super) struct Version<'a> {
    pub key: &'a str,
    pub hash: &'a str,
}

/// `plugin.run` for one item of a run or a trial (`mode` `live` or `dry`, RN03b); none when its target cannot be read.
pub(super) fn plugin_params(
    (vault, root, browsers): (&VaultHandle, &Path, &Path),
    (run, item): (&str, &RunItem),
    version: &Version<'_>,
    (mode, deadline_ms): (&str, u64),
) -> Option<Value> {
    let (parts, _) = vault.call(|vault| Ok(target_of(vault, item, browsers)));
    let mut params = parts.ok()?.ok()?;
    params["runId"] = json!(run);
    params["itemId"] = json!(item.id);
    params["root"] = json!(root.to_str()?);
    params["key"] = json!(version.key);
    params["hash"] = json!(version.hash);
    params["mode"] = json!(mode);
    params["deadlineMs"] = json!(deadline_ms);
    Some(params)
}

/// Asks the sidecar to run one target while a watch aborts it once `halted` says so.
pub(super) fn ask_target(
    call: SidecarCall<'_>,
    (run, params): (&str, Value),
    wait: Duration,
    halted: &(dyn Fn() -> bool + Sync),
) -> Ending {
    let answered = AtomicBool::new(false);
    thread::scope(|scope| {
        scope.spawn(|| watch(call, run, &answered, halted));
        let reply = call("plugin.run", params, wait);
        answered.store(true, Ordering::SeqCst);
        reply.map_or(Ending::Gone, |reply| ending_of(&reply))
    })
}

/// `plugin.run` for one target, while a watch aborts it when the run stops or is paused.
fn run_target(runner: &PluginRunner<'_>, run: &str, item: &RunItem, pinned: &Pinned) -> Ending {
    let version = Version {
        key: &pinned.plugin.key,
        hash: &pinned.hash,
    };
    let Some(params) = plugin_params(
        (runner.vault, runner.root, runner.browsers),
        (run, item),
        &version,
        ("live", pinned.deadline_ms),
    ) else {
        return Ending::Failed(None);
    };
    let wait = pinned.deadline_ms.saturating_sub((runner.clock)()) + ANSWER_GRACE_MS;
    let halted = || !runner.book.is_active(run) || runner.book.is_paused(run);
    ask_target(
        runner.call,
        (run, params),
        Duration::from_millis(wait),
        &halted,
    )
}

fn watch(
    call: SidecarCall<'_>,
    run: &str,
    answered: &AtomicBool,
    halted: &(dyn Fn() -> bool + Sync),
) {
    let mut asked = false;
    while !answered.load(Ordering::SeqCst) {
        thread::sleep(WATCH_EVERY);
        if halted() && !asked {
            asked = true;
            drop(call("plugin.abort", json!({ "runId": run }), SHORT_TIMEOUT));
        }
    }
}

/// Moves the target by how it ended; false when the run cannot go on.
fn settle(
    runner: &PluginRunner<'_>,
    database: &Database,
    at: (&str, &str),
    ending: Ending,
    pinned: &Pinned,
) -> bool {
    let (book, now) = (runner.book, (runner.clock)());
    let step = &pinned.step;
    let moved = match ending {
        Ending::Done => book.finish_item(database, at, (step, None), now),
        Ending::Failed(code) => book.finish_item(
            database,
            at,
            (step, Some(&error_word(code.as_deref()))),
            now,
        ),
        Ending::Crash => book.finish_item(database, at, (step, Some(&Word::of("crash"))), now),
        Ending::Stopped if book.is_paused(at.0) => book.requeue_item(database, at, now),
        Ending::Stopped => book.stop_item(database, at, now),
        Ending::Broken | Ending::Gone => {
            let name = Word::parse(&pinned.plugin.key.replace('-', "_"))
                .unwrap_or_else(|| Word::of("plugin"));
            book.crash(database, at.0, &name, now);
            return false;
        }
    };
    // A move refused here means the run ended and settled the target itself.
    let _ = moved;
    true
}
