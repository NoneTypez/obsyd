//! The plugin bench shared by the PL02 tests (ADR 0082): the W07 bench (a vault on files with one funded wallet, the
//! local chain as Ethereum, ETH priced), the real sidecar wired to the run book for `sign_request` and `plugin_step`,
//! a folder of installed plugins, and helpers to write a plugin, install it, allow a run of it and run it.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use obsyd_core::commands::{
    CachedPricing, InstallRequest, InstallResult, PLUGIN_CALL_METHODS, PluginCallHandler,
    PluginCallScope, PluginError, PluginPins, PluginRunner, PluginStepHandler, STEP_METHOD,
    install_plugin_with, plugin_call_with, plugin_step_with, run_plugin_with,
};
use obsyd_core::db::{Allowed, Database, Plugins, RunPlugin, Runs};
use obsyd_core::limits::LimitInput;
use obsyd_core::runs::{
    ESTIMATE_REQUEST_METHOD, Permit, RunSigningHandler, SIGN_REQUEST_METHOD, TrialBook,
    TrialEstimateHandler,
};
use obsyd_core::sidecar::rpc::{ErrorCode, RpcError};
use obsyd_core::sidecar::{Handler, Sidecar, SidecarCommand, SidecarError, Tap};
use obsyd_core::signer::exchange::{SIGN_METHOD, SigningHandler};
use obsyd_core::vault::{Clock, SystemClock};
use serde_json::Value;

use super::Scratch;
use super::node::{node_path, repository, sidecar_main};
use super::transfer::{Bench, bench, serve_ethereum, signing};

/// What the application routes: signatures and plugin steps reach the run book, the plugins' calls the core (PL07),
/// and, with a stub exchange, the exchange signing of its reads.
struct Router {
    runs: RunSigningHandler,
    trials: TrialEstimateHandler,
    steps: PluginStepHandler,
    calls: PluginCallHandler,
    exchange: Option<SigningHandler>,
}

impl Handler for Router {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        match (method, &self.exchange) {
            (SIGN_REQUEST_METHOD, _) => self.runs.handle(method, params),
            (ESTIMATE_REQUEST_METHOD, _) => self.trials.handle(method, params),
            (STEP_METHOD, _) => self.steps.handle(method, params),
            (SIGN_METHOD, Some(exchange)) => exchange.handle(method, params),
            _ if PLUGIN_CALL_METHODS.contains(&method) => self.calls.handle(method, params),
            _ => Err(RpcError::new(ErrorCode::MethodNotFound)),
        }
    }
}

/// A stub exchange the bench signs reads for: its origin and the signing handler with a policy that names it.
pub struct ExchangeSide {
    pub origin: String,
    pub signing: SigningHandler,
}

fn calls(
    bench: &Bench,
    (pins, trials): (&Arc<PluginPins>, &Arc<TrialBook>),
    origin: Option<String>,
) -> PluginCallHandler {
    let (vault, book, pins, trials) = (
        Arc::clone(&bench.vault),
        Arc::clone(&bench.book),
        Arc::clone(pins),
        Arc::clone(trials),
    );
    PluginCallHandler::new(move |method, params| {
        let scope = PluginCallScope {
            vault: &vault,
            book: &book,
            trials: &trials,
            pins: &pins,
            now_ms: SystemClock.now_ms(),
            exchange_url: origin.as_deref(),
        };
        plugin_call_with(&scope, method, params)
    })
}

pub struct PluginBench {
    pub bench: Bench,
    pub sidecar: Sidecar,
    pub tap: Tap,
    pub pins: Arc<PluginPins>,
    pub trials: Arc<TrialBook>,
    pub root: PathBuf,
    /// The folder of the profiles' browsers (PL03).
    pub browsers: PathBuf,
    pub scratch: Scratch,
}

/// `estimate_request` of the trial of the bench, at the cached prices (as the application wires it).
fn estimates(bench: &Bench, trials: &Arc<TrialBook>) -> TrialEstimateHandler {
    let (vault, trials) = (Arc::clone(&bench.vault), Arc::clone(trials));
    TrialEstimateHandler::new(move |request| {
        let database = vault
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        let pricing = CachedPricing::new(database, SystemClock.now_ms());
        trials.estimate(&pricing, &request)
    })
}

/// The sidecar from source; `trusting` adds the test certificate of `api.example.org` (the example's host).
pub fn command(trusting: bool) -> SidecarCommand {
    let mut args = Vec::new();
    if trusting {
        let trust = repository()
            .join("packages")
            .join("sidecar")
            .join("test")
            .join("trust-test-ca.ts");
        args.push("--import".into());
        args.push(trust.into_os_string());
    }
    args.push(sidecar_main().into_os_string());
    SidecarCommand::new(node_path(), args)
}

pub fn plugin_bench(trusting: bool) -> PluginBench {
    plugin_bench_with(trusting, |_| None)
}

/// The bench with a stub exchange made from its vault and book (`exchange`), when given.
pub fn plugin_bench_with(
    trusting: bool,
    exchange: impl FnOnce(&Bench) -> Option<ExchangeSide>,
) -> PluginBench {
    plugin_bench_on(command(trusting), exchange)
}

/// The bench on a sidecar of `command` (RN03b: a stand-in that ignores the trial's mode).
pub fn plugin_bench_on(
    command: SidecarCommand,
    exchange: impl FnOnce(&Bench) -> Option<ExchangeSide>,
) -> PluginBench {
    let bench = bench();
    let exchange = exchange(&bench);
    let pins = Arc::new(PluginPins::default());
    let trials = Arc::new(TrialBook::default());
    let steps = {
        let (vault, book) = (Arc::clone(&bench.vault), Arc::clone(&bench.book));
        let pins = Arc::clone(&pins);
        PluginStepHandler::new(move |params| {
            let database = vault
                .call(|v| Ok(v.store_mut().database()))
                .0
                .expect("database");
            plugin_step_with((&book, &pins), &database, params, SystemClock.now_ms())
        })
    };
    let origin = exchange.as_ref().map(|side| side.origin.clone());
    let router = Router {
        runs: signing(&bench, None),
        trials: estimates(&bench, &trials),
        steps,
        calls: calls(&bench, (&pins, &trials), origin),
        exchange: exchange.map(|side| side.signing),
    };
    let tap: Tap = Arc::new(std::sync::Mutex::new(Vec::new()));
    let sidecar = Sidecar::start_tapped(command, Arc::new(router), Some(Arc::clone(&tap)))
        .expect("the sidecar starts");
    serve_ethereum(&bench, &sidecar);
    let scratch = Scratch::new();
    let root = scratch.file("plugins");
    let browsers = scratch.file("browser");
    PluginBench {
        bench,
        sidecar,
        tap,
        pins,
        trials,
        root,
        browsers,
        scratch,
    }
}

impl PluginBench {
    pub fn database(&self) -> Database {
        self.bench
            .vault
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database")
    }

    pub fn call(
        &self,
    ) -> impl Fn(&str, Value, Duration) -> Result<Value, SidecarError> + Sync + '_ {
        move |method: &str, params: Value, timeout: Duration| {
            self.sidecar.call(method, params, timeout)
        }
    }

    /// Writes a plugin package into a folder of the scratch: `files` are `(path, text)`.
    pub fn package(&self, name: &str, files: &[(&str, &str)]) -> PathBuf {
        let dir = self.scratch.file(name);
        for (path, text) in files {
            let file = dir.join(path);
            fs::create_dir_all(file.parent().expect("a folder")).expect("makes the folder");
            fs::write(file, text).expect("writes");
        }
        dir
    }

    pub fn install(
        &self,
        source: &Path,
        expected: Option<&str>,
    ) -> Result<InstallResult, PluginError> {
        let call = self.call();
        let request = InstallRequest {
            source,
            root: &self.root,
            expected_hash: expected,
        };
        install_plugin_with(&self.database(), &call, &self.pins, &request)
    }

    pub fn enable(&self, plugin: &InstallResult) {
        Plugins::new(self.database())
            .set_enabled(&plugin.plugin_id, true)
            .expect("turns on");
    }

    /// A run of the plugin's current version for `wallets`, the contracts of `allow` permitted.
    pub fn allow_run(
        &self,
        plugin: &InstallResult,
        wallets: &[String],
        allow: Vec<Allowed>,
    ) -> String {
        let current = Plugins::new(self.database())
            .get(&plugin.plugin_id)
            .expect("the plugin");
        let permit = Permit {
            project_id: None,
            limits: LimitInput::defaults(),
            wallet_ids: wallets.to_vec(),
            allow,
            plugin: Some(RunPlugin {
                plugin_id: current.id,
                code_hash: current.code_hash,
            }),
        };
        let database = self.database();
        self.bench
            .vault
            .call(|v| {
                Ok(self
                    .bench
                    .book
                    .approve(v, &database, &permit, SystemClock.now_ms()))
            })
            .0
            .expect("the vault")
            .expect("allows the run")
    }

    pub fn run(&self, run: &str) -> Result<(), PluginError> {
        let call = self.call();
        let clock = || SystemClock.now_ms();
        let runner = PluginRunner {
            vault: &self.bench.vault,
            book: &self.bench.book,
            pins: &self.pins,
            call: &call,
            root: &self.root,
            browsers: &self.browsers,
            clock: &clock,
        };
        run_plugin_with(&runner, run)
    }

    /// `(step, key)` of every line of a run that names a target.
    pub fn steps(&self, run: &str) -> Vec<(String, String)> {
        Runs::new(self.database())
            .events(run)
            .expect("reads")
            .into_iter()
            .filter(|event| event.item.is_some())
            .map(|event| {
                (
                    event.step,
                    event.message.split(';').next().unwrap_or("").to_owned(),
                )
            })
            .collect()
    }

    /// The version folders of a plugin on the disk.
    pub fn versions(&self, key: &str) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(self.root.join(key))
            .map(|dir| {
                dir.flatten()
                    .map(|entry| entry.file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names
    }
}

/// A manifest of a plugin without requests: `steps` its words.
pub fn manifest(id: &str, version: &str, steps: &[&str]) -> String {
    let steps: Vec<String> = steps.iter().map(|step| format!("\"{step}\"")).collect();
    format!(
        "{{\"id\":\"{id}\",\"version\":\"{version}\",\"description\":\"A test plugin of PL02\",\
         \"entry\":\"src/index.ts\",\"kind\":\"task\",\"sdk\":1,\"requests\":[],\"steps\":[{}]}}",
        steps.join(",")
    )
}

/// The path of a fixture of the sidecar's plugin tests.
pub fn fixture(name: &str) -> PathBuf {
    repository()
        .join("packages")
        .join("sidecar")
        .join("test")
        .join("fixtures")
        .join("plugins")
        .join(name)
}

pub fn template() -> PathBuf {
    repository().join("templates").join("plugin")
}
