//! Z03 — the mandatory security checks of the product rules end to end: no log, event, answer or file holds a secret.
//! One installation on files with the real sidecar is used the way a person uses it (`common/sweep*.rs`): keys of
//! the six networks, eight exchanges, a proxy, accounts, an own RPC with a key, a plugin run, a transfer, a new
//! password and recovery key, a backup, the export of every set. Then every place it wrote — every table value, every
//! file on the disk, every answer and its `Debug`, the vault's events, the run listeners and the notices, the
//! sidecar's output and plugin console — is searched for every secret in every form (`common/leak.rs`).
//!
//! Class 1 secrets (keys, exchange API secrets, passwords, the recovery key) are nowhere, the traffic to the sidecar
//! included. Class 2 and 3 secrets (proxy password, account token and password, the service key of an RPC) reach the
//! sidecar only in the messages pinned here, as `tests/bindings.rs` pins the commands that return a secret. And the
//! searcher finds every key where it is shown on purpose, so «nowhere» means something.

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;
use std::sync::OnceLock;

use common::PLAIN_HEADER;
use common::leak::{Haystack, Secret};
use common::leak_places::traffic_lines;
use common::sweep::{OKX_PASSPHRASE, PROXY_PASSWORD, SOURCE_KEY, TOKEN, TWITTER_PASSWORD, begin};
use common::sweep_runs::go_on;

struct Findings {
    places: usize,
    keys: usize,
    /// A secret and the places outside the sidecar's traffic that hold it.
    leaks: Vec<(String, Vec<String>)>,
    /// Secrets the places that show them on purpose do not hold.
    unshown: Vec<String>,
    /// For a class 1 secret: the messages to or from the sidecar that hold it.
    crossed: Vec<(String, BTreeSet<String>)>,
    /// For a class 2 or 3 secret: the messages that carry it.
    routed: BTreeMap<String, BTreeSet<String>>,
    /// The files of the installation, and those of them a stock SQLite reader could open.
    files: Vec<String>,
    plain: Vec<String>,
}

/// Every file under `dir` (by its path) with whether it starts as a plain SQLite database.
fn files_under(dir: &Path, found: &mut Vec<(String, bool)>) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() {
            files_under(&path, found);
        } else {
            let head = fs::read(&path).unwrap_or_default();
            found.push((path.display().to_string(), head.starts_with(PLAIN_HEADER)));
        }
    }
}

fn routed_secrets() -> Vec<Secret> {
    vec![
        Secret::text("the proxy password", PROXY_PASSWORD),
        Secret::text("the Discord token", TOKEN),
        Secret::text("the Twitter password", TWITTER_PASSWORD),
        Secret::text("the RPC service key", SOURCE_KEY),
        Secret::text("the OKX passphrase", OKX_PASSPHRASE),
    ]
}

/// The messages of the traffic that hold `secret`, by method.
fn messages_with(traffic: &Haystack, secret: &Secret) -> BTreeSet<String> {
    traffic.places_of(secret).into_iter().collect()
}

fn sweep() -> Findings {
    let mut world = begin();
    let keys = go_on(&mut world);
    let mut traffic = Haystack::default();
    for (method, line) in traffic_lines(&world.bench.tap) {
        traffic.add_text(&method, &line);
    }
    let routed = routed_secrets();
    let class_one: Vec<&Secret> = keys.iter().chain(&world.secrets).collect();
    let leaks = class_one
        .iter()
        .copied()
        .chain(&routed)
        .map(|s| (s.name.clone(), world.hay.places_of(s)))
        .filter(|(_, at)| !at.is_empty())
        .collect();
    let must_show = keys
        .iter()
        .chain(
            world
                .secrets
                .iter()
                .filter(|s| s.name == "the recovery key"),
        )
        .chain(&routed[1..3]);
    let unshown = must_show
        .filter(|s| world.shown.places_of(s).is_empty())
        .map(|s| s.name.clone())
        .collect();
    let crossed = class_one
        .iter()
        .map(|s| (s.name.clone(), messages_with(&traffic, s)))
        .filter(|(_, at)| !at.is_empty())
        .collect();
    let routed = routed
        .iter()
        .map(|s| (s.name.clone(), messages_with(&traffic, s)))
        .collect();
    let mut files = Vec::new();
    files_under(&world.bench.bench.scratch.file(""), &mut files);
    files_under(&world.bench.scratch.file(""), &mut files);
    Findings {
        plain: files
            .iter()
            .filter(|(_, plain)| *plain)
            .map(|(f, _)| f.clone())
            .collect(),
        files: files.into_iter().map(|(f, _)| f).collect(),
        places: world.hay.len(),
        keys: keys.len(),
        leaks,
        unshown,
        crossed,
        routed,
    }
}

fn findings() -> &'static Findings {
    static FOUND: OnceLock<Findings> = OnceLock::new();
    FOUND.get_or_init(sweep)
}

#[test]
fn the_searcher_finds_every_key_where_it_is_shown_on_purpose() {
    let found = findings();
    assert_eq!(
        found.keys, 13,
        "six imported, six generated, the bench's wallet"
    );
    assert!(found.places > 100, "{} places searched", found.places);
    assert!(
        found.unshown.is_empty(),
        "not found where shown: {:?}",
        found.unshown
    );
}

#[test]
fn no_secret_is_in_any_answer_event_log_table_or_file() {
    let found = findings();
    assert!(found.leaks.is_empty(), "secrets found: {:#?}", found.leaks);
}

#[test]
fn no_class_one_secret_reaches_the_sidecar() {
    let found = findings();
    assert!(
        found.crossed.is_empty(),
        "in the traffic: {:#?}",
        found.crossed
    );
}

#[test]
fn a_class_two_or_three_secret_travels_only_in_its_own_messages() {
    let found = findings();
    let pinned: BTreeMap<String, BTreeSet<String>> = [
        ("the proxy password", &["proxy.check", "plugin.run"][..]),
        ("the Discord token", &["answer to account_token"][..]),
        ("the Twitter password", &[][..]),
        ("the RPC service key", &["evm.chainId"][..]),
        // ADR 0028 «A+»: OKX takes its passphrase as a header in clear, so the request the core signs carries it.
        (
            "the OKX passphrase",
            &["answer to sign_exchange_request"][..],
        ),
    ]
    .into_iter()
    .map(|(name, methods)| {
        let methods = methods.iter().map(|m| (*m).to_owned()).collect();
        (name.to_owned(), methods)
    })
    .collect();
    assert_eq!(found.routed, pinned);
}

#[test]
fn no_database_on_the_disk_opens_without_the_password() {
    let found = findings();
    // The profiles' browser folders (PL03) are Chrome's own plain files: Q120, ADR 0111. This sweep runs no browser.
    for name in ["obsyd.db", "vault.keys", "obsyd-backup.obsyd"] {
        assert!(
            found.files.iter().any(|f| f.ends_with(name)),
            "{name} is among the files searched: {:?}",
            found.files
        );
    }
    assert!(
        found.plain.is_empty(),
        "plain SQLite files: {:?}",
        found.plain
    );
}
