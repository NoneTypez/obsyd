//! PL02 criterion 1 (ADR 0080, 0082): a plugin cannot read a key or a secret. The thief below hides `process` and
//! `fetch` behind computed names, so the package check (a check, not the boundary) lets it install — and the sandbox
//! still denies it: it cannot read `vault.keys` or `obsyd.db` (their paths come to it as the logins of its target's
//! accounts), nor reach the network directly. Then every message between the core and the sidecar, every line of the
//! run and of the audit log is searched for the private key and the master password: neither is anywhere.

mod common;

use common::evm::PASSWORD;
use common::plugin::{PluginBench, manifest, plugin_bench};
use obsyd_core::db::{NewAccount, NewProfile, ProfileAccounts, Profiles, Wallets};
use obsyd_core::vault::PasswordInput;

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

/// Puts the bench's wallet into a profile whose two accounts are the paths of the vault's files.
fn profile_with_the_vault_paths(bench: &PluginBench) {
    let database = bench.database();
    let profile = Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 001".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("a profile");
    for file in ["vault.keys", "obsyd.db"] {
        let path = bench.bench.scratch.file(file);
        assert!(path.exists(), "{file} is on the disk");
        ProfileAccounts::new(database.clone())
            .add(NewAccount {
                profile_id: profile.clone(),
                kind: "other".to_owned(),
                login: path.to_string_lossy().into_owned(),
                secret_id: None,
            })
            .expect("an account");
    }
    Wallets::new(database)
        .assign(&bench.bench.wallet, Some(&profile))
        .expect("assigns");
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
    profile_with_the_vault_paths(&bench);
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
    assert_eq!(
        tried,
        [
            ("read", "step_failed"),
            ("read", "step_failed"),
            ("net", "step_failed"),
            ("read", "itemDone"),
        ],
        "the sandbox denied every read and the network; the target itself ended"
    );
    let lines = every_line(&bench);
    for secret in [private_key(&bench), PASSWORD.to_owned()] {
        for piece in pieces(&secret) {
            assert!(
                !lines.contains(&piece),
                "a piece of a secret is in the traffic or the log"
            );
        }
    }
}
