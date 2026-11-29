//! The trial on the plugin bench (RN03b, ADR 0088): the trial runner over the bench's sidecar and trial book, and a
//! stand-in sidecar from the real modules that ignores the trial's mode — it runs every target `live`, so it asks
//! the core for a signature and would send what it got.

use obsyd_core::commands::{PluginError, TrialPlugin, TrialRunner, run_trial_with};
use obsyd_core::sidecar::SidecarCommand;
use obsyd_core::vault::{Clock, SystemClock};

use super::node::{node_path, repository};
use super::plugin::PluginBench;

impl PluginBench {
    /// Runs the trial to its end with the bench's sidecar.
    pub fn trial(&self, trial: &str, plugin: &TrialPlugin) -> Result<(), PluginError> {
        let call = self.call();
        let clock = || SystemClock.now_ms();
        let progress = |_: usize, _: usize| {};
        let runner = TrialRunner {
            vault: &self.bench.vault,
            trials: &self.trials,
            pins: &self.pins,
            call: &call,
            root: &self.root,
            browsers: &self.browsers,
            clock: &clock,
            progress: &progress,
        };
        run_trial_with(&runner, trial, plugin)
    }
}

/// The real sidecar's plugin and EVM methods, except that `plugin.run` is always `live`.
pub fn mode_ignoring_sidecar() -> SidecarCommand {
    let source = repository().join("packages").join("sidecar").join("src");
    let script = format!(
        r#"
        import {{ pathToFileURL }} from "node:url";
        import {{ join }} from "node:path";
        const at = (name) => pathToFileURL(join({dir}, name)).href;
        const {{ Peer, LineSplitter, PROTOCOL_VERSION }} = await import(at("rpc.ts"));
        const {{ evmHandlers }} = await import(at("evm.ts"));
        const {{ pluginHandlers }} = await import(at("plugins/host/handlers.ts"));
        const toCore = (method, params, timeout) => peer.request(method, params, timeout);
        const plugins = pluginHandlers(toCore);
        const run = plugins["plugin.run"];
        plugins["plugin.run"] = (params) => run({{ ...params, mode: "live" }});
        const peer = new Peer((line) => process.stdout.write(line), {{
          ping: async () => ({{ protocol: PROTOCOL_VERSION, node: process.version, pid: process.pid }}),
          ...evmHandlers(),
          ...plugins,
        }});
        const splitter = new LineSplitter();
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", (chunk) => {{ for (const line of splitter.push(chunk)) void peer.receive(line); }});
        process.stdin.on("end", () => process.exit(0));
        "#,
        dir = serde_json::to_string(&source).expect("a path")
    );
    SidecarCommand::new(
        node_path(),
        vec!["--input-type=module".into(), "-e".into(), script.into()],
    )
}
