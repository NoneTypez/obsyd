//! PL02 criteria 2, 3 and the template of 6 (ADR 0082) with the real sidecar and a vault on files: a package whose
//! hash is not the expected one is refused and nothing is written; a clean copy of the template installs as it is;
//! a plugin installed while the sidecar runs is listed (off), and once on, a new run takes it — the same sidecar
//! process, no restart, no build.

mod common;

use common::plugin::{fixture, manifest, plugin_bench, template};
use obsyd_core::commands::{PluginError, ProblemCode};
use obsyd_core::db::{InstallKind, Plugins, RunStatus, Runs};

const STEADY: &str = "import type { PluginContext } from \"@obsyd/plugin-sdk\";\n\
export default async function run(ctx: PluginContext): Promise<void> {\n\
  await ctx.log.step(\"check\", \"ok\");\n\
}\n";

#[test]
fn a_package_whose_hash_is_not_the_expected_one_is_refused_and_nothing_is_written() {
    let bench = plugin_bench(false);
    let wrong = "0".repeat(64);
    let refused = bench.install(&fixture("example"), Some(&wrong));
    let Err(PluginError::Package(problems)) = refused else {
        panic!("refused as a package problem: {refused:?}");
    };
    assert_eq!(
        problems.iter().map(|p| p.code).collect::<Vec<_>>(),
        [ProblemCode::HashMismatch]
    );
    assert!(
        Plugins::new(bench.database())
            .list()
            .expect("lists")
            .is_empty()
    );
    assert!(
        !bench.root.exists()
            || std::fs::read_dir(&bench.root)
                .expect("reads")
                .next()
                .is_none()
    );
}

#[test]
fn a_clean_copy_of_the_template_installs_as_it_is() {
    let bench = plugin_bench(false);
    let installed = bench.install(&template(), None).expect("installs");
    assert_eq!(installed.kind, InstallKind::New);
    assert!(!installed.enabled, "a fresh plugin is off");
    assert_eq!(
        bench.versions(&installed.key),
        std::slice::from_ref(&installed.hash)
    );
}

#[test]
fn a_plugin_installed_while_the_app_runs_is_listed_and_a_new_run_takes_it() {
    let bench = plugin_bench(false);
    let before = bench.sidecar.pid();
    let source = bench.package(
        "steady",
        &[
            ("manifest.json", &manifest("steady", "1.0.0", &["check"])),
            ("src/index.ts", STEADY),
        ],
    );
    let installed = bench.install(&source, None).expect("installs");
    let listed = Plugins::new(bench.database()).list().expect("lists");
    assert_eq!(listed.len(), 1);
    assert_eq!(
        (listed[0].key.as_str(), listed[0].enabled),
        ("steady", false)
    );
    bench.enable(&installed);
    let run = bench.allow_run(
        &installed,
        std::slice::from_ref(&bench.bench.wallet),
        Vec::new(),
    );
    bench.run(&run).expect("runs");
    assert_eq!(bench.sidecar.pid(), before, "the same sidecar process");
    assert_eq!(
        bench.steps(&run),
        [
            ("check".to_owned(), "itemStart".to_owned()),
            ("check".to_owned(), "itemDone".to_owned())
        ]
    );
    let record = Runs::new(bench.database()).get(&run).expect("the run");
    assert_eq!(record.status, RunStatus::Done);
}

#[test]
fn the_core_takes_only_a_step_of_the_pinned_version_of_a_run_its_runner_carries_out() {
    use obsyd_core::commands::{Held, plugin_step_with};
    use obsyd_core::runs::{RunError, Word};
    use obsyd_core::vault::{Clock, SystemClock};
    use serde_json::json;

    let bench = plugin_bench(false);
    let source = bench.package(
        "steady",
        &[
            ("manifest.json", &manifest("steady", "1.0.0", &["check"])),
            ("src/index.ts", STEADY),
        ],
    );
    let installed = bench.install(&source, None).expect("installs");
    let run = bench.allow_run(
        &installed,
        std::slice::from_ref(&bench.bench.wallet),
        Vec::new(),
    );
    let (book, database, now) = (&bench.bench.book, bench.database(), SystemClock.now_ms());
    let item = book.items_of(&run)[0].id.clone();
    book.start_item(&database, (&run, &item), &Word::of("check"), now)
        .expect("starts");
    let step = |name: &str| json!({ "runId": run, "itemId": item, "step": name, "result": "ok" });
    let refused = plugin_step_with((book, &bench.pins), &database, step("check"), now);
    assert_eq!(
        refused,
        Err(RunError::UnknownRun),
        "no runner holds the run"
    );
    bench.pins.hold(
        &run,
        Held {
            key: installed.key.clone(),
            hash: installed.hash.clone(),
            steps: vec!["check".to_owned()],
        },
    );
    let other = plugin_step_with((book, &bench.pins), &database, step("claim"), now);
    assert_eq!(
        other,
        Err(RunError::Malformed),
        "not a step of the pinned version"
    );
    plugin_step_with((book, &bench.pins), &database, step("check"), now).expect("a step of it");
}
