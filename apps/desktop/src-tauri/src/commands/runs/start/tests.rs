//! A new run from the window (RN03, ADR 0087): the plan of targets and the skipped ones, and the start — refused
//! without all three limits, without the typed number of targets and for a disabled plugin (criteria 1 and 2),
//! otherwise one run of the plugin's current version for exactly the planned wallets.

use super::{
    RunLimitsInput, RunRequest, StartRun, StartRunError, TargetSkip, TargetsOn, like_with,
    plan_with, start_with,
};
use crate::db::test_support::count_rows;
use crate::db::{NewProfile, NewProxy, PluginInstall, Plugins, Profiles, Proxies, Runs, Wallets};
use crate::runs::testing::{Bench, NAMES, TOKEN};

const HASH: &str = "abababababababababababababababababababababababababababababababab";

pub(super) fn install(bench: &Bench, kind: &str, enabled: bool) -> String {
    let manifest = format!(
        "{{\"id\":\"drop\",\"kind\":\"{kind}\",\"steps\":[\"eligibility\",\"claim\"],\
         \"contracts\":{{\"evm:1\":[\"{TOKEN}\"],\"evm:10\":[\"{TOKEN}\"]}}}}"
    );
    let plugins = Plugins::new(bench.database.clone());
    let id = plugins
        .install(&PluginInstall {
            key: "drop".to_owned(),
            name: "drop".to_owned(),
            version: "1.2.0".to_owned(),
            code_hash: HASH.to_owned(),
            manifest,
        })
        .expect("installs")
        .id;
    plugins.set_enabled(&id, enabled).expect("switches");
    id
}

/// Profiles «Farm 001»…«Farm 005», each with one wallet of the bench; the last one's proxy failed its check.
pub(super) fn profiles(bench: &Bench) -> Vec<String> {
    let profiles = Profiles::new(bench.database.clone());
    let proxies = Proxies::new(bench.database.clone());
    let failed = proxies
        .add(NewProxy {
            scheme: "socks5".to_owned(),
            host: "198.51.100.7".to_owned(),
            port: 1080,
            login: None,
            secret_id: None,
        })
        .expect("adds a proxy");
    proxies
        .record_check(&failed, None, "2026-11-27T10:00:00Z")
        .expect("records");
    NAMES
        .iter()
        .enumerate()
        .map(|(at, name)| {
            let id = profiles
                .create(NewProfile {
                    label: format!("Farm 00{}", at + 1),
                    group_id: None,
                    proxy_id: (at == 4).then(|| failed.clone()),
                    notes: String::new(),
                })
                .expect("adds a profile");
            Wallets::new(bench.database.clone())
                .assign(&bench.wallet(name), Some(&id))
                .expect("assigns");
            id
        })
        .collect()
}

pub(super) fn request(bench: &Bench, plugin: &str, count: u32) -> RunRequest {
    RunRequest {
        project_id: bench.project.clone(),
        plugin_id: plugin.to_owned(),
        on: TargetsOn::Profiles,
        group_id: None,
        count,
    }
}

fn defaults() -> RunLimitsInput {
    RunLimitsInput {
        max_usd: Some("800".to_owned()),
        max_actions: Some(150),
        hours: Some(6),
    }
}

fn start(bench: &mut Bench, run: &StartRun) -> Result<String, StartRunError> {
    let now = bench.now();
    start_with(&mut bench.vault, &bench.book, &bench.database, run, now)
}

#[test]
fn the_plan_takes_the_first_targets_and_names_the_skipped() {
    let bench = Bench::new();
    let plugin = install(&bench, "task", true);
    profiles(&bench);
    Profiles::new(bench.database.clone())
        .create(NewProfile {
            label: "Farm 000".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("adds a profile without a wallet");

    let plan = plan_with(&bench.database, &request(&bench, &plugin, 3)).expect("plans");

    let names: Vec<&str> = plan.targets.iter().map(|t| t.name.as_str()).collect();
    assert_eq!(names, ["Farm 001", "Farm 002", "Farm 003"]);
    let skipped: Vec<(&str, TargetSkip)> = plan
        .skipped
        .iter()
        .map(|s| (s.name.as_str(), s.reason))
        .collect();
    assert_eq!(
        skipped,
        [
            ("Farm 000", TargetSkip::NoWallet),
            ("Farm 005", TargetSkip::ProxyFail)
        ]
    );
    assert_eq!(plan.steps, ["eligibility", "claim"]);
    assert!(plan.targets[0].address.starts_with("0x"));
}

#[test]
fn wallets_of_the_pool_are_the_targets_on_wallets() {
    let bench = Bench::new();
    let plugin = install(&bench, "task", true);
    let mut asked = request(&bench, &plugin, 50);
    asked.on = TargetsOn::Wallets;

    let plan = plan_with(&bench.database, &asked).expect("plans");

    assert_eq!(plan.targets.len(), NAMES.len());
    assert!(plan.skipped.is_empty());
}

#[test]
fn a_run_without_any_one_limit_does_not_start() {
    let mut bench = Bench::new();
    let plugin = install(&bench, "task", true);
    profiles(&bench);
    let cases = [
        RunLimitsInput {
            max_usd: None,
            ..defaults()
        },
        RunLimitsInput {
            max_actions: None,
            ..defaults()
        },
        RunLimitsInput {
            hours: None,
            ..defaults()
        },
        RunLimitsInput {
            max_usd: Some("6000".to_owned()),
            ..defaults()
        },
    ];
    for limits in cases {
        let run = StartRun {
            request: request(&bench, &plugin, 4),
            limits,
            typed: 4,
        };
        assert_eq!(start(&mut bench, &run), Err(StartRunError::Limits));
    }
    assert_eq!(count_rows(&bench.database, "runs"), 0);
}

#[test]
fn a_run_without_the_typed_number_of_targets_does_not_start() {
    let mut bench = Bench::new();
    let plugin = install(&bench, "task", true);
    profiles(&bench);
    for typed in [0, 3, 5, 50] {
        let run = StartRun {
            request: request(&bench, &plugin, 50),
            limits: defaults(),
            typed,
        };
        assert_eq!(start(&mut bench, &run), Err(StartRunError::WrongCount));
    }
    assert_eq!(count_rows(&bench.database, "runs"), 0);
}

#[test]
fn a_disabled_plugin_or_an_adapter_cannot_start() {
    let mut bench = Bench::new();
    profiles(&bench);
    let off = install(&bench, "task", false);
    let run = StartRun {
        request: request(&bench, &off, 4),
        limits: defaults(),
        typed: 4,
    };
    assert_eq!(start(&mut bench, &run), Err(StartRunError::PluginDisabled));
    Plugins::new(bench.database.clone())
        .remove(&off)
        .expect("removes");
    let adapter = install(&bench, "adapter", true);
    let run = StartRun {
        request: request(&bench, &adapter, 4),
        limits: defaults(),
        typed: 4,
    };
    assert_eq!(start(&mut bench, &run), Err(StartRunError::NotATask));
    assert_eq!(count_rows(&bench.database, "runs"), 0);
}

#[test]
fn the_typed_number_starts_one_pinned_run_of_the_planned_wallets() {
    let mut bench = Bench::new();
    let plugin = install(&bench, "task", true);
    profiles(&bench);
    let run = StartRun {
        request: request(&bench, &plugin, 50),
        limits: defaults(),
        typed: 4,
    };

    let id = start(&mut bench, &run).expect("starts");

    assert!(bench.book.is_active(&id));
    let record = Runs::new(bench.database.clone()).get(&id).expect("the run");
    assert_eq!(record.project_id.as_deref(), Some(bench.project.as_str()));
    let pinned = record.plugin.expect("pinned");
    assert_eq!(
        (pinned.plugin_id.as_str(), pinned.code_hash.as_str()),
        (plugin.as_str(), HASH)
    );
    let items = bench.book.items_of(&id);
    assert_eq!(items.len(), 4);
    assert!(
        !items
            .iter()
            .any(|item| item.wallet_id.as_deref() == Some(bench.wallet(NAMES[4]).as_str()))
    );
    assert_eq!(count_rows(&bench.database, "run_allowlist"), 2);
}

#[test]
fn a_run_like_this_gives_its_project_plugin_and_limits() {
    let mut bench = Bench::new();
    let plugin = install(&bench, "task", true);
    profiles(&bench);
    let limits = RunLimitsInput {
        max_usd: Some("250.5".to_owned()),
        max_actions: Some(40),
        hours: Some(3),
    };
    let run = StartRun {
        request: request(&bench, &plugin, 2),
        limits: limits.clone(),
        typed: 2,
    };
    let id = start(&mut bench, &run).expect("starts");

    let draft = like_with(&bench.database, &id).expect("reads");

    assert_eq!(draft.project_id, bench.project);
    assert_eq!(draft.plugin_id.as_deref(), Some(plugin.as_str()));
    assert_eq!(draft.limits, limits);
    assert_eq!(
        like_with(&bench.database, "missing"),
        Err(StartRunError::UnknownRun)
    );
}
