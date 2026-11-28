//! RN03b (ADR 0088), criteria 1 and 2 with the real sidecar and a local chain: the trial of the control example runs
//! `dry` — the claim is built and estimated, never signed or sent — and its estimate is exactly gas × maxFeePerGas ×
//! the cached ETH price; a wallet whose balance is below it is named. A stand-in sidecar that ignores the trial's mode
//! and asks for a signature gets none: a trial holds no key and is no run, so the chain takes nothing.

mod common;

use common::plugin::{PluginBench, fixture, plugin_bench, plugin_bench_on};
use common::plugin_profile::{PROXY_LOGIN, PROXY_PASSWORD};
use common::plugin_site::site;
use common::plugin_trial::mode_ignoring_sidecar;
use common::proxy::socks5_to;
use obsyd_core::commands::{
    DryOutcome, DryRunReport, RunRequest, TargetsOn, dry_report, open_trial_with,
};
use obsyd_core::db::decimal::multiply;
use obsyd_core::db::{NewProject, Projects, Runs};
use serde_json::Value;

const DROP: &str = "0x000000000000000000000000000000000000e0a1";
/// The ETH price the transfer bench caches: $3 000.12.
const PRICE: (&str, u32) = ("300012", 2);

/// The example installed and enabled, a project with it, the bench's wallet in a profile behind a proxy; the trial
/// of that one target run to its end.
fn trial_of(bench: &PluginBench) -> DryRunReport {
    let installed = bench.install(&fixture("example"), None).expect("installs");
    bench.enable(&installed);
    let database = bench.database();
    let project = Projects::new(database.clone())
        .create(NewProject {
            name: "Example Drop".to_owned(),
            description: String::new(),
            status: "claim".to_owned(),
            chains: vec!["evm".to_owned()],
        })
        .expect("a project");
    let request = RunRequest {
        project_id: project,
        plugin_id: installed.plugin_id,
        on: TargetsOn::Profiles,
        group_id: None,
        count: 50,
    };
    let (trial, plugin) = open_trial_with(&bench.trials, &database, &request).expect("opens");
    bench.trial(&trial, &plugin).expect("runs the trial");
    let report = dry_report(&bench.trials, &trial).expect("a report");
    assert_eq!(
        Runs::new(database).latest_id(),
        Ok(None),
        "a trial writes no run"
    );
    report
}

fn traffic(bench: &PluginBench) -> String {
    String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned()
}

/// The transaction the sidecar asked the core to estimate.
fn estimated_tx(bench: &PluginBench) -> Value {
    traffic(bench)
        .lines()
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .find(|message| message["method"] == "estimate_request")
        .map(|message| message["params"]["tx"].clone())
        .expect("an estimate was asked")
}

fn eligible_bench(command: Option<obsyd_core::sidecar::SidecarCommand>) -> PluginBench {
    let bench = match command {
        Some(command) => plugin_bench_on(command, |_| None),
        None => plugin_bench(true),
    };
    bench.bench.chain.allow_calls(DROP);
    bench
}

#[test]
fn the_trial_estimates_the_claim_exactly_and_the_chain_takes_nothing() {
    let bench = eligible_bench(None);
    let page = site(r#"{"eligible":true}"#);
    let (proxy_port, _) = socks5_to(PROXY_LOGIN, PROXY_PASSWORD, Some(page.port));
    bench.profile_behind(proxy_port);
    let nonce_before = bench.bench.chain.with(|state| state.nonces.clone());

    let report = trial_of(&bench);

    assert!(report.finished && !report.going);
    let target = &report.targets[0];
    assert_eq!(target.outcome, DryOutcome::Passed);
    assert_eq!(target.address, bench.bench.address);
    let tx = estimated_tx(&bench);
    let wei = multiply(
        tx["gas"].as_str().expect("gas"),
        0,
        tx["maxFeePerGas"].as_str().expect("fee"),
        0,
    )
    .expect("wei");
    let (raw, decimals) = multiply(&wei.0, 18, PRICE.0, PRICE.1).expect("usd");
    let spend = target.spend.as_ref().expect("an estimate");
    let exact =
        obsyd_core::db::decimal::compare_decimals((&spend.raw, spend.decimals), (&raw, decimals));
    assert_eq!(
        exact,
        std::cmp::Ordering::Equal,
        "gas × maxFeePerGas × price"
    );
    assert_eq!(target.gas, target.spend, "a claim without value is all gas");
    assert_eq!(report.spend, *spend);
    assert!(bench.bench.chain.taken().is_empty(), "nothing was sent");
    assert!(
        !bench
            .bench
            .chain
            .methods()
            .contains(&"eth_sendRawTransaction".to_owned())
    );
    assert_eq!(
        bench.bench.chain.with(|state| state.nonces.clone()),
        nonce_before
    );
    assert!(
        !traffic(&bench).contains("\"sign_request\""),
        "no signature asked"
    );
}

#[test]
fn a_wallet_below_the_estimate_is_named() {
    let bench = eligible_bench(None);
    let page = site(r#"{"eligible":true}"#);
    let (proxy_port, _) = socks5_to(PROXY_LOGIN, PROXY_PASSWORD, Some(page.port));
    bench.profile_behind(proxy_port);
    let address = bench.bench.address.to_ascii_lowercase();
    bench
        .bench
        .chain
        .with(|state| state.balances.insert(address, 1));

    let report = trial_of(&bench);

    assert_eq!(report.targets[0].outcome, DryOutcome::LowBalance);
    assert!(report.targets[0].spend.is_some(), "the estimate stands");
    assert!(bench.bench.chain.taken().is_empty());
}

#[test]
fn a_sidecar_that_ignores_the_trial_gets_no_signature_and_sends_nothing() {
    let bench = eligible_bench(Some(mode_ignoring_sidecar()));
    // The stand-in trusts no test certificate: the site of the example does not answer, so the plugin is told
    // nothing about eligibility. A plugin of its own asks for the claim straight away.
    let files = [
        ("manifest.json", CLAIMER_MANIFEST),
        ("src/index.ts", CLAIMER_SOURCE),
    ];
    let installed = bench
        .install(&bench.package("claimer", &files), None)
        .expect("installs");
    bench.enable(&installed);
    let database = bench.database();
    let project = Projects::new(database.clone())
        .create(NewProject {
            name: "Claimer".to_owned(),
            description: String::new(),
            status: "claim".to_owned(),
            chains: vec!["evm".to_owned()],
        })
        .expect("a project");
    let request = RunRequest {
        project_id: project,
        plugin_id: installed.plugin_id,
        on: TargetsOn::Wallets,
        group_id: None,
        count: 50,
    };
    let (trial, plugin) = open_trial_with(&bench.trials, &database, &request).expect("opens");
    bench.trial(&trial, &plugin).expect("runs the trial");

    let report = dry_report(&bench.trials, &trial).expect("a report");
    assert_eq!(report.targets[0].outcome, DryOutcome::Failed);
    assert!(
        traffic(&bench).contains("\"sign_request\""),
        "the stand-in asked"
    );
    assert!(
        !traffic(&bench).contains("\"raw\""),
        "the core signed nothing"
    );
    assert!(
        bench.bench.chain.taken().is_empty(),
        "the chain took nothing"
    );
    assert_eq!(Runs::new(database).latest_id(), Ok(None));
}

const CLAIMER_MANIFEST: &str = r#"{
  "id": "claimer",
  "version": "1.0.0",
  "description": "Claims the fictional drop at once",
  "entry": "src/index.ts",
  "kind": "task",
  "sdk": 1,
  "requests": ["signing"],
  "contracts": { "evm:1": ["0x000000000000000000000000000000000000e0a1"] },
  "steps": ["claim"]
}"#;

const CLAIMER_SOURCE: &str = r#"import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  await ctx.sign.evm({ chainId: 1, to: "0x000000000000000000000000000000000000e0a1", data: "0x4e71d92d" });
}
"#;
