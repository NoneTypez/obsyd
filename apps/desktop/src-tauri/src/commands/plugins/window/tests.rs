//! The install wizard of the window (PL04, ADR 0083) with a sidecar stand-in: the chosen folder stays in the core,
//! the check gives three distinct answers, and the install writes only the hash that passed the check.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use serde_json::{Value, json};

use super::super::{PluginError, PluginPins, ProblemCode};
use super::{
    PickedPlugin, PluginCheck, PluginKind, PluginRequest, check_with, install_with, pick_with,
};
use crate::db::Plugins;
use crate::db::test_support::{TempDir as Scratch, memory_database};
use crate::sidecar::SidecarError;

pub(super) const HASH: &str = "f64a68f2958a97cd6e5c486be5edee0214c8bc08cefddba57f4adcd76e03a048";

type Answer = Box<dyn Fn(&str, &Value) -> Value + Sync>;

/// A sidecar that answers every method from `answer` and remembers what it was asked.
pub(super) struct Stand {
    pub asked: Mutex<Vec<(String, Value)>>,
    answer: Answer,
}

impl Stand {
    pub fn new(answer: impl Fn(&str, &Value) -> Value + Sync + 'static) -> Self {
        Self {
            asked: Mutex::new(Vec::new()),
            answer: Box::new(answer),
        }
    }

    pub fn call(&self, method: &str, params: Value, _: Duration) -> Result<Value, SidecarError> {
        self.asked
            .lock()
            .expect("lock")
            .push((method.to_owned(), params.clone()));
        Ok((self.answer)(method, &params))
    }

    pub fn methods(&self) -> Vec<String> {
        let asked = self.asked.lock().expect("lock");
        asked.iter().map(|(method, _)| method.clone()).collect()
    }
}

pub(super) fn manifest() -> Value {
    json!({ "id": "recap", "name": "Recap", "version": "0.2.0", "description": "Sums up the day",
        "entry": "src/index.ts", "kind": "task", "sdk": 1, "requests": ["network"], "hosts": ["api.example.org"] })
}

fn passed() -> Value {
    json!({ "ok": true, "problems": [], "manifest": manifest(), "hash": HASH, "files": 6, "size": 900 })
}

fn folder(scratch: &Scratch) -> PathBuf {
    let dir = scratch.path().join("recap");
    for (path, text) in [
        ("manifest.json", "{}"),
        ("src/index.ts", "x"),
        (".hidden/a.ts", "x"),
        (".DS_Store", "x"),
    ] {
        let file = dir.join(path);
        fs::create_dir_all(file.parent().expect("parent")).expect("folder");
        fs::write(file, text).expect("file");
    }
    dir
}

fn picked(path: &Path) -> PickedPlugin {
    let picked = PickedPlugin::default();
    pick_with(&picked, Some(path.to_path_buf()));
    picked
}

#[test]
fn a_closed_dialog_changes_nothing_and_a_chosen_folder_shows_its_name_and_files() {
    let scratch = Scratch::new();
    let dir = folder(&scratch);
    let state = picked(&dir);
    assert_eq!(pick_with(&state, None), None);
    assert_eq!(state.path(), Some(dir.clone()));
    let info = pick_with(&state, Some(dir)).expect("chosen");
    assert_eq!((info.name.as_str(), info.files), ("recap", 2));
}

#[test]
fn a_passed_check_shows_the_manifest_and_the_whole_hash_and_asks_with_the_path_and_the_hash() {
    let scratch = Scratch::new();
    let dir = folder(&scratch);
    let state = picked(&dir);
    let stand = Stand::new(|_, _| passed());
    let check =
        check_with(&state, &|m, p, t| stand.call(m, p, t), Some(" F64A68F2 ")).expect("checks");
    let PluginCheck::Passed(package) = check else {
        panic!("passed: {check:?}")
    };
    assert_eq!(
        (
            package.key.as_str(),
            package.name.as_str(),
            package.version.as_str()
        ),
        ("recap", "Recap", "0.2.0")
    );
    assert_eq!(
        (package.kind, package.requests.clone()),
        (PluginKind::Task, vec![PluginRequest::Network])
    );
    assert_eq!(
        (package.hash.as_str(), package.files, package.expected),
        (HASH, 6, true)
    );
    let asked = stand.asked.lock().expect("lock");
    assert_eq!(asked[0].0, "plugin.inspect");
    assert_eq!(
        asked[0].1,
        json!({ "source": dir.to_str().expect("utf-8"), "expectedHash": "F64A68F2" })
    );
}

#[test]
fn a_broken_manifest_and_a_wrong_hash_are_different_answers() {
    let scratch = Scratch::new();
    let state = picked(&folder(&scratch));
    let refused = Stand::new(|_, _| {
        json!({ "ok": false, "problems": [
            { "code": "manifest", "rule": "missing", "path": "manifest.json", "field": "version", "detail": "required" },
            { "code": "forbiddenImport", "path": "src/index.ts", "line": 3, "detail": "fs" }
        ], "manifest": null, "hash": null, "files": 6, "size": 900 })
    });
    let check = check_with(&state, &|m, p, t| refused.call(m, p, t), None).expect("checks");
    let PluginCheck::Refused { problems, files } = check else {
        panic!("refused: {check:?}")
    };
    assert_eq!(files, 6);
    assert_eq!(
        problems
            .iter()
            .map(|p| (p.code, p.field.clone(), p.line))
            .collect::<Vec<_>>(),
        [
            (ProblemCode::Manifest, Some("version".to_owned()), None),
            (ProblemCode::ForbiddenImport, None, Some(3))
        ]
    );
    let mismatch = Stand::new(|_, _| {
        json!({ "ok": false, "problems": [{ "code": "hashMismatch", "detail": "x" }], "manifest": null,
            "hash": HASH, "files": 6, "size": 900 })
    });
    let check = check_with(
        &state,
        &|m, p, t| mismatch.call(m, p, t),
        Some("9c41e0a7d2b8"),
    )
    .expect("checks");
    assert_eq!(
        check,
        PluginCheck::Mismatch {
            computed: HASH.to_owned(),
            files: 6
        }
    );
}

#[test]
fn a_check_without_a_folder_or_with_an_expected_hash_that_is_not_hex_asks_nothing() {
    let stand = Stand::new(|_, _| passed());
    let call = |m: &str, p: Value, t| stand.call(m, p, t);
    assert_eq!(
        check_with(&PickedPlugin::default(), &call, None),
        Err(PluginError::NoFolder)
    );
    let scratch = Scratch::new();
    let state = picked(&folder(&scratch));
    for bad in ["xyz", &"a".repeat(65)] {
        assert_eq!(
            check_with(&state, &call, Some(bad)),
            Err(PluginError::BadExpectedHash)
        );
    }
    assert!(stand.methods().is_empty());
}

#[test]
fn the_install_expects_the_hash_that_passed_the_check_and_forgets_the_folder() {
    let scratch = Scratch::new();
    let dir = folder(&scratch);
    let state = picked(&dir);
    let stand = Stand::new(|method, _| match method {
        "plugin.install" => passed(),
        _ => passed(),
    });
    let call = |m: &str, p: Value, t| stand.call(m, p, t);
    let database = memory_database();
    let root = scratch.path().join("plugins");
    let pins = PluginPins::default();
    assert_eq!(
        install_with(&database, &call, &pins, &root, &state),
        Err(PluginError::NoFolder)
    );
    check_with(&state, &call, None).expect("checks");
    let installed = install_with(&database, &call, &pins, &root, &state).expect("installs");
    assert_eq!(
        (installed.name.as_str(), installed.enabled),
        ("Recap", false)
    );
    let asked = stand.asked.lock().expect("lock").clone();
    assert_eq!(asked[1].0, "plugin.install");
    assert_eq!(asked[1].1["expectedHash"], json!(HASH));
    assert_eq!(asked[1].1["source"], json!(dir.to_str().expect("utf-8")));
    assert_eq!(
        Plugins::new(database.clone()).list().expect("lists").len(),
        1
    );
    assert_eq!(state.path(), None);
}

#[test]
fn a_folder_changed_after_the_check_installs_nothing() {
    let scratch = Scratch::new();
    let state = picked(&folder(&scratch));
    let stand = Stand::new(|method, _| match method {
        "plugin.install" => {
            json!({ "ok": false, "problems": [{ "code": "hashMismatch", "detail": "x" }] })
        }
        _ => passed(),
    });
    let call = |m: &str, p: Value, t| stand.call(m, p, t);
    let database = memory_database();
    check_with(&state, &call, None).expect("checks");
    let root = scratch.path().join("plugins");
    let done = install_with(&database, &call, &PluginPins::default(), &root, &state);
    assert_eq!(done, Err(PluginError::Changed));
    assert!(Plugins::new(database).list().expect("lists").is_empty());
}

#[test]
fn choosing_another_folder_drops_the_passed_check() {
    let scratch = Scratch::new();
    let dir = folder(&scratch);
    let state = picked(&dir);
    let stand = Stand::new(|_, _| passed());
    let call = |m: &str, p: Value, t| stand.call(m, p, t);
    check_with(&state, &call, None).expect("checks");
    pick_with(&state, Some(dir));
    let root = scratch.path().join("plugins");
    let done = install_with(
        &memory_database(),
        &call,
        &PluginPins::default(),
        &root,
        &state,
    );
    assert_eq!(done, Err(PluginError::NoFolder));
}
