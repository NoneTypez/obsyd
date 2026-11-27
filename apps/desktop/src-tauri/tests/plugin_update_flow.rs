//! PL02 criterion 4 (ADR 0082) with the real sidecar: an update of a plugin while a run of it goes on does not break
//! that run. The run is pinned to the version it started with: its targets — also the one that starts after the
//! update — run the old code; the old folder stays while the run holds it and goes when it ends; a new run takes the
//! new version.

mod common;

use std::thread;
use std::time::{Duration, Instant};

use common::plugin::{PluginBench, manifest, plugin_bench};
use obsyd_core::commands::{ChainKey, GenerateWallets, generate_with};
use obsyd_core::db::{InstallKind, RunStatus, Runs};

/// v1 logs `one` and takes a moment, so the update lands while its run goes on.
const V1: &str = "import type { PluginContext } from \"@obsyd/plugin-sdk\";\n\
export default async function run(ctx: PluginContext): Promise<void> {\n\
  await ctx.log.step(\"one\", \"ok\");\n\
  await new Promise((resolve) => setTimeout(resolve, 1500));\n\
}\n";

const V2: &str = "import type { PluginContext } from \"@obsyd/plugin-sdk\";\n\
export default async function run(ctx: PluginContext): Promise<void> {\n\
  await ctx.log.step(\"two\", \"ok\");\n\
}\n";

fn second_wallet(bench: &PluginBench) -> String {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let created = bench
        .bench
        .vault
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("makes");
    created[0].id.clone()
}

fn done_steps(bench: &PluginBench, run: &str) -> Vec<String> {
    bench
        .steps(run)
        .into_iter()
        .filter(|(_, key)| key == "itemDone")
        .map(|(step, _)| step)
        .collect()
}

fn wait_for(what: impl Fn() -> bool) {
    let until = Instant::now() + Duration::from_secs(20);
    while !what() {
        assert!(Instant::now() < until, "timed out");
        thread::sleep(Duration::from_millis(50));
    }
}

#[test]
fn an_update_does_not_break_a_going_run_and_a_new_run_takes_the_new_version() {
    let bench = plugin_bench(false);
    let wallets = [bench.bench.wallet.clone(), second_wallet(&bench)];
    let v1 = bench.package(
        "v1",
        &[
            ("manifest.json", &manifest("phased", "1.0.0", &["one"])),
            ("src/index.ts", V1),
        ],
    );
    let old = bench.install(&v1, None).expect("installs v1");
    bench.enable(&old);
    let going = bench.allow_run(&old, &wallets, Vec::new());
    let new = thread::scope(|scope| {
        let runner = scope.spawn(|| bench.run(&going));
        wait_for(|| done_steps(&bench, &going).len() == 1);
        let v2 = bench.package(
            "v2",
            &[
                ("manifest.json", &manifest("phased", "2.0.0", &["two"])),
                ("src/index.ts", V2),
            ],
        );
        let new = bench.install(&v2, None).expect("installs v2 while v1 runs");
        assert_eq!(
            new.kind,
            InstallKind::Updated {
                previous_hash: old.hash.clone()
            }
        );
        assert!(new.enabled, "an update keeps the switch");
        let mut both = vec![old.hash.clone(), new.hash.clone()];
        both.sort();
        assert_eq!(bench.versions("phased"), both, "the going run holds v1");
        runner.join().expect("the runner").expect("runs");
        new
    });
    eprintln!(
        "STEPS {:?}",
        obsyd_core::db::Runs::new(bench.database()).events(&going)
    );
    assert_eq!(
        done_steps(&bench, &going),
        ["one", "one"],
        "both targets ran v1"
    );
    let record = Runs::new(bench.database()).get(&going).expect("the run");
    assert_eq!(record.status, RunStatus::Done);
    assert_eq!(
        bench.versions("phased"),
        std::slice::from_ref(&new.hash),
        "v1 went with its run"
    );
    let next = bench.allow_run(&new, &wallets[..1], Vec::new());
    bench.run(&next).expect("runs");
    assert_eq!(done_steps(&bench, &next), ["two"]);
}
