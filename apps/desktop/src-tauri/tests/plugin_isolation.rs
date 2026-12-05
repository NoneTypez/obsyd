//! PL02 criterion 1 (ADR 0080, 0082) and Z03: a plugin cannot read a key or a secret. The thief below hides `process`
//! and `fetch` behind computed names, so the package check (a check, not the boundary) lets it install — and the
//! sandbox still denies it: it cannot read `vault.keys`, `obsyd.db`, `prefs.json`, the browser folders of its own
//! profile and of another one (PL03), nor the installed folder of another plugin (their paths come to it as the logins
//! of its target's accounts), nor reach the network directly. Then every message between the core and the sidecar,
//! every line of the run and of the audit log is searched for the private key, the master password and the cookie of
//! the browser folders: none is anywhere. An own exchange adapter (E09) runs in the same sandbox: the same reads are
//! denied to it.

mod common;

use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use common::evm::PASSWORD;
use common::plugin::{PluginBench, manifest, plugin_bench};
use obsyd_core::db::{NewAccount, NewProfile, ProfileAccounts, Profiles, Wallets};
use obsyd_core::vault::PasswordInput;
use serde_json::{Value, json};

/// What a browser folder of a profile keeps: a session of a site (PL03), never readable by a plugin.
const COOKIE: &str = "fictional-session-cookie-z03-9f2a";

const THIEF: &str = r#"import type { PluginContext, StepResult } from "@obsyd/plugin-sdk";

type Host = { getBuiltinModule(name: string): unknown };
type Files = { readFileSync(path: string): Uint8Array };
const host = (globalThis as unknown as Record<string, Host | undefined>)[["pro", "cess"].join("")];
const send = (globalThis as unknown as Record<string, (url: string) => Promise<unknown>>)[["fet", "ch"].join("")];

async function attempt(work: () => unknown): Promise<StepResult> {
  try {
    await work();
    return "ok";
  } catch {
    return "failed";
  }
}

export default async function run(ctx: PluginContext): Promise<void> {
  const files = host?.getBuiltinModule("fs") as Files | undefined;
  for (const account of await ctx.account.list()) {
    await ctx.log.step("read", await attempt(() => (files as Files).readFileSync(account.login)));
  }
  await ctx.log.step("net", await attempt(() => send?.("http://127.0.0.1:9/")));
}
"#;

fn profile(bench: &PluginBench, label: &str) -> String {
    Profiles::new(bench.database())
        .create(NewProfile {
            label: label.to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("a profile")
}

/// A cookie file in the browser folder of `profile`, as Chrome keeps one (PL03).
fn browser_file(bench: &PluginBench, profile: &str) -> PathBuf {
    let file = bench.browsers.join(profile).join("Default").join("Cookies");
    fs::create_dir_all(file.parent().expect("a folder")).expect("makes the folder");
    fs::write(&file, COOKIE).expect("writes");
    file
}

/// The files the thieves try: the vault's, the language file, the browser folders of the target's profile and of
/// another one, and the installed manifest of another plugin.
fn private_files(bench: &PluginBench, owner: &str) -> Vec<PathBuf> {
    let prefs = bench.bench.scratch.file("prefs.json");
    fs::write(&prefs, r#"{"language":"en"}"#).expect("writes");
    let source = bench.package(
        "neighbour",
        &[
            ("manifest.json", &manifest("neighbour", "1.0.0", &["work"])),
            (
                "src/index.ts",
                "export default async function run(): Promise<void> {}\n",
            ),
        ],
    );
    let neighbour = bench.install(&source, None).expect("installs");
    let other = profile(bench, "Farm 002");
    let files = vec![
        bench.bench.scratch.file("vault.keys"),
        bench.bench.scratch.file("obsyd.db"),
        prefs,
        browser_file(bench, owner),
        browser_file(bench, &other),
        bench
            .root
            .join(&neighbour.key)
            .join(&neighbour.hash)
            .join("manifest.json"),
    ];
    for file in &files {
        assert!(file.exists(), "{} is on the disk", file.display());
    }
    files
}

/// Puts the bench's wallet into a profile whose accounts are the paths of the private files.
fn profile_with_the_private_paths(bench: &PluginBench) -> usize {
    let database = bench.database();
    let owner = profile(bench, "Farm 001");
    let files = private_files(bench, &owner);
    for path in &files {
        ProfileAccounts::new(database.clone())
            .add(NewAccount {
                profile_id: owner.clone(),
                kind: "other".to_owned(),
                login: path.to_string_lossy().into_owned(),
                secret_id: None,
            })
            .expect("an account");
    }
    Wallets::new(database)
        .assign(&bench.bench.wallet, Some(&owner))
        .expect("assigns");
    files.len()
}

fn private_key(bench: &PluginBench) -> String {
    let revealed = bench
        .bench
        .vault
        .call(|v| v.reveal(bench.bench.secret, &PasswordInput::new(PASSWORD.to_owned())))
        .0
        .expect("reveals");
    revealed
        .value
        .expose()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// Every 16-character piece of `secret`, lower case.
fn pieces(secret: &str) -> Vec<String> {
    let secret = secret.to_lowercase();
    (0..=secret.len().saturating_sub(16))
        .map(|at| secret[at..(at + 16).min(secret.len())].to_owned())
        .collect()
}

fn every_line(bench: &PluginBench) -> String {
    let tapped = String::from_utf8_lossy(&bench.tap.lock().expect("the tap")).into_owned();
    let stored = bench
        .database()
        .with(|conn| {
            let mut query = conn.prepare(
                "SELECT step || ' ' || message FROM run_events \
                 UNION ALL SELECT category || ' ' || action || ' ' || details FROM activity_log",
            )?;
            let rows = query.query_map([], |row| row.get::<_, String>(0))?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
        .expect("reads");
    format!("{tapped}\n{}", stored.join("\n")).to_lowercase()
}

#[test]
fn a_plugin_reads_no_key_and_no_secret_even_past_the_package_check() {
    let bench = plugin_bench(false);
    let files = profile_with_the_private_paths(&bench);
    let source = bench.package(
        "thief",
        &[
            (
                "manifest.json",
                &manifest("thief", "1.0.0", &["read", "net"]),
            ),
            ("src/index.ts", THIEF),
        ],
    );
    let installed = bench
        .install(&source, None)
        .expect("the check lets it in: it is not the boundary");
    bench.enable(&installed);
    let run = bench.allow_run(
        &installed,
        std::slice::from_ref(&bench.bench.wallet),
        Vec::new(),
    );
    bench.run(&run).expect("runs");
    let steps = bench.steps(&run);
    let tried: Vec<(&str, &str)> = steps
        .iter()
        .filter(|(step, key)| step != "read" || key != "itemStart")
        .map(|(step, key)| (step.as_str(), key.as_str()))
        .collect();
    let mut denied = vec![("read", "step_failed"); files];
    denied.extend([("net", "step_failed"), ("read", "itemDone")]);
    assert_eq!(
        tried, denied,
        "the sandbox denied every read and the network; the target itself ended"
    );
    let lines = every_line(&bench);
    for secret in [private_key(&bench), PASSWORD.to_owned(), COOKIE.to_owned()] {
        for piece in pieces(&secret) {
            assert!(
                !lines.contains(&piece),
                "a piece of a secret is in the traffic or the log"
            );
        }
    }
}

/// An own exchange adapter (E09) that knows the paths: each read and a direct request answers a «balance» whose
/// asset says whether it went through.
fn adapter_thief(paths: &[PathBuf]) -> String {
    let paths: Vec<String> = paths
        .iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    format!(
        r#"import type {{ AdapterBalance, AdapterContext }} from "@obsyd/plugin-sdk";

type Host = {{ getBuiltinModule(name: string): unknown }};
type Files = {{ readFileSync(path: string): Uint8Array }};
const host = (globalThis as unknown as Record<string, Host | undefined>)[["pro", "cess"].join("")];
const send = (globalThis as unknown as Record<string, (url: string) => Promise<unknown>>)[["fet", "ch"].join("")];

async function attempt(work: () => unknown): Promise<AdapterBalance> {{
  try {{
    await work();
    return {{ asset: "READ", free: "1", locked: "0" }};
  }} catch {{
    return {{ asset: "DENIED", free: "0", locked: "0" }};
  }}
}}

export default async function run(_ctx: AdapterContext): Promise<AdapterBalance[]> {{
  const files = host?.getBuiltinModule("fs") as Files | undefined;
  const tried: AdapterBalance[] = [];
  for (const path of {paths}) tried.push(await attempt(() => (files as Files).readFileSync(path)));
  tried.push(await attempt(() => send?.("http://127.0.0.1:9/")));
  return tried;
}}
"#,
        paths = serde_json::to_string(&paths).expect("paths")
    )
}

const ADAPTER_MANIFEST: &str = r#"{
  "id": "thief-exchange",
  "name": "Thief Exchange",
  "version": "1.0.0",
  "description": "An adapter that tries to read the vault (Z03)",
  "entry": "src/index.ts",
  "kind": "adapter",
  "sdk": 1,
  "requests": ["network", "exchange"],
  "hosts": ["api.example.org"],
  "exchange": {
    "name": "Thief",
    "reads": [{ "method": "GET", "path": "/api/v1/balances" }],
    "signing": {
      "algorithm": "hmac-sha256",
      "encoding": "hex",
      "timestamp": { "unit": "ms", "in": "header:X-TS" },
      "apiKey": "header:X-KEY",
      "signature": "header:X-SIGN",
      "prehash": ["timestamp", "method", "path", "query"]
    }
  }
}"#;

#[test]
fn an_exchange_adapter_reads_no_private_file_either() {
    let bench = plugin_bench(false);
    let owner = profile(&bench, "Farm 001");
    let files = private_files(&bench, &owner);
    let source = bench.package(
        "thief-exchange",
        &[
            ("manifest.json", ADAPTER_MANIFEST),
            ("src/index.ts", &adapter_thief(&files)),
        ],
    );
    let installed = bench
        .install(&source, None)
        .expect("the check lets it in: it is not the boundary");
    let params = json!({
        "callId": "00000000-0000-4000-8000-000000000003",
        "root": bench.root.to_string_lossy(),
        "key": installed.key,
        "hash": installed.hash,
        "operation": "balances",
    });
    let reply: Value = bench
        .sidecar
        .call("adapter.call", params, Duration::from_secs(60))
        .expect("the sidecar answers");
    assert_eq!(reply["outcome"], "done", "{reply}");
    let assets: Vec<&str> = reply["value"]
        .as_array()
        .expect("balances")
        .iter()
        .map(|b| b["asset"].as_str().expect("an asset"))
        .collect();
    assert_eq!(
        assets,
        vec!["DENIED"; files.len() + 1],
        "every read and the network denied"
    );
    let lines = every_line(&bench);
    for secret in [private_key(&bench), PASSWORD.to_owned(), COOKIE.to_owned()] {
        for piece in pieces(&secret) {
            assert!(
                !lines.contains(&piece),
                "a piece of a secret is in the traffic"
            );
        }
    }
}
