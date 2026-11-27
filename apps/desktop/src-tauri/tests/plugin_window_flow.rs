//! PL04 (ADR 0083) with the real sidecar and a vault on files: the wizard of the window — a folder chosen in the core,
//! the check before the trust, the install of exactly the checked code — and the deletion. Criterion 1 at the core:
//! an installed plugin is in the list at once, the same sidecar process; criterion 2: a broken manifest and a hash
//! that is not the entered one are different answers; the hash shown is the one `pnpm plugin:check` prints.

mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use common::node::{node_path, repository};
use common::plugin::{PluginBench, fixture, manifest, plugin_bench, template};
use obsyd_core::commands::{
    ManifestRule, PickedPlugin, PluginCheck, PluginError, ProblemCode, check_with, delete_with,
    install_with, list_plugins_with, pick_with,
};
use obsyd_core::db::{Plugins, ProjectTasks};

/// The hash `pnpm plugin:check <dir>` prints (PL06's CLI, the line `hash  <hex>`).
fn printed_hash(dir: &Path) -> String {
    let out = Command::new(node_path())
        .current_dir(repository())
        .args([
            "--disable-warning=ExperimentalWarning",
            "packages/sidecar/src/plugins/package/cli.ts",
        ])
        .arg(dir)
        .output()
        .expect("the check runs");
    let text = String::from_utf8(out.stdout).expect("utf-8");
    text.lines()
        .find_map(|line| line.strip_prefix("hash  "))
        .unwrap_or_else(|| panic!("no hash: {text}"))
        .to_owned()
}

fn copy_of(bench: &PluginBench, from: &Path, name: &str) -> PathBuf {
    let to = bench.scratch.file(name);
    copy_dir(from, &to);
    to
}

fn copy_dir(from: &Path, to: &Path) {
    fs::create_dir_all(to).expect("makes the folder");
    for entry in fs::read_dir(from).expect("reads") {
        let entry = entry.expect("an entry");
        let target = to.join(entry.file_name());
        if entry.file_type().expect("a type").is_dir() {
            copy_dir(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).expect("copies");
        }
    }
}

fn check(bench: &PluginBench, picked: &PickedPlugin, expected: Option<&str>) -> PluginCheck {
    check_with(picked, &bench.call(), expected).expect("checks")
}

fn install(bench: &PluginBench, picked: &PickedPlugin) -> Result<String, PluginError> {
    install_with(
        &bench.database(),
        &bench.call(),
        &bench.pins,
        &bench.root,
        picked,
    )
    .map(|done| done.id)
}

#[test]
fn the_template_and_the_example_install_from_the_wizard_with_the_hash_plugin_check_prints() {
    let bench = plugin_bench(false);
    let before = bench.sidecar.pid();
    for (from, name) in [(template(), "template"), (fixture("example"), "example")] {
        let dir = copy_of(&bench, &from, name);
        let picked = PickedPlugin::default();
        let info = pick_with(&picked, Some(dir.clone())).expect("chosen");
        assert_eq!(info.name, name);
        let PluginCheck::Passed(package) = check(&bench, &picked, None) else {
            panic!("{name} passes the check");
        };
        assert_eq!(package.hash, printed_hash(&dir), "{name}");
        let id = install(&bench, &picked).expect("installs");
        let rows = list_plugins_with(&bench.database()).expect("lists");
        let row = rows
            .iter()
            .find(|row| row.id == id)
            .expect("listed at once");
        assert_eq!(
            (row.hash.as_str(), row.enabled),
            (package.hash.as_str(), false)
        );
        assert!(bench.root.join(&package.key).join(&package.hash).is_dir());
    }
    assert_eq!(bench.sidecar.pid(), before, "no restart");
}

#[test]
fn a_broken_manifest_and_a_wrong_hash_are_different_answers_and_install_nothing() {
    let bench = plugin_bench(false);
    let broken = bench.package(
        "broken",
        &[
            ("manifest.json", "{\"id\":\"broken\",\"description\":\"x\",\"kind\":\"task\",\"sdk\":1,\"requests\":[]}"),
            ("src/index.ts", "export default async function run() {}\n"),
        ],
    );
    let picked = PickedPlugin::default();
    pick_with(&picked, Some(broken));
    let PluginCheck::Refused { problems, .. } = check(&bench, &picked, None) else {
        panic!("refused");
    };
    let fields: Vec<_> = problems
        .iter()
        .map(|p| (p.code, p.rule, p.field.as_deref()))
        .collect();
    assert_eq!(
        fields,
        [
            (
                ProblemCode::Manifest,
                Some(ManifestRule::Missing),
                Some("version")
            ),
            (
                ProblemCode::Manifest,
                Some(ManifestRule::Missing),
                Some("entry")
            )
        ]
    );
    assert_eq!(install(&bench, &picked), Err(PluginError::NoFolder));
    let good = copy_of(&bench, &fixture("example"), "example");
    pick_with(&picked, Some(good.clone()));
    let mismatch = check(&bench, &picked, Some("9c41e0a7d2b8"));
    assert_eq!(
        mismatch,
        PluginCheck::Mismatch {
            computed: printed_hash(&good),
            files: match &mismatch {
                PluginCheck::Mismatch { files, .. } => *files,
                _ => 0,
            },
        }
    );
    assert_eq!(install(&bench, &picked), Err(PluginError::NoFolder));
    assert!(
        Plugins::new(bench.database())
            .list()
            .expect("lists")
            .is_empty()
    );
}

#[test]
fn a_folder_changed_after_the_check_installs_nothing() {
    let bench = plugin_bench(false);
    let dir = bench.package(
        "steady",
        &[
            ("manifest.json", &manifest("steady", "1.0.0", &["check"])),
            ("src/index.ts", "export default async function run() {}\n"),
        ],
    );
    let picked = PickedPlugin::default();
    pick_with(&picked, Some(dir.clone()));
    assert!(matches!(
        check(&bench, &picked, None),
        PluginCheck::Passed(_)
    ));
    fs::write(
        dir.join("src/index.ts"),
        "export default async function run() { }\n",
    )
    .expect("changes");
    assert_eq!(install(&bench, &picked), Err(PluginError::Changed));
    assert!(
        Plugins::new(bench.database())
            .list()
            .expect("lists")
            .is_empty()
    );
    assert!(!bench.root.join("steady").exists());
}

#[test]
fn deleting_keeps_the_tasks_removes_the_files_and_waits_for_a_going_run() {
    let bench = plugin_bench(false);
    let dir = bench.package(
        "steady",
        &[
            ("manifest.json", &manifest("steady", "1.0.0", &["check"])),
            ("src/index.ts", "export default async function run() {}\n"),
        ],
    );
    let installed = bench.install(&dir, None).expect("installs");
    let database = bench.database();
    let projects = obsyd_core::db::Projects::new(database.clone());
    let project = projects
        .create(obsyd_core::db::NewProject {
            name: "Fictional".to_owned(),
            description: String::new(),
            status: "active".to_owned(),
            chains: Vec::new(),
        })
        .expect("a project");
    let tasks = ProjectTasks::new(database.clone());
    tasks
        .add(&project, "Check", Some(&installed.plugin_id))
        .expect("a task");
    bench.enable(&installed);
    let run = bench.allow_run(
        &installed,
        std::slice::from_ref(&bench.bench.wallet),
        Vec::new(),
    );
    let call = bench.call();
    let held = delete_with(
        &database,
        &call,
        &bench.pins,
        &bench.root,
        &installed.plugin_id,
    );
    assert_eq!(held, Err(PluginError::InActiveRun));
    bench.run(&run).expect("runs");
    delete_with(
        &database,
        &call,
        &bench.pins,
        &bench.root,
        &installed.plugin_id,
    )
    .expect("deletes");
    assert!(
        Plugins::new(database.clone())
            .list()
            .expect("lists")
            .is_empty()
    );
    assert!(tasks.list(&project).expect("lists")[0].plugin.is_none());
    assert!(!bench.root.join("steady").exists());
}
