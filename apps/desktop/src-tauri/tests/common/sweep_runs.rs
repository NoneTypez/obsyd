//! Z03: the second half of the sweep (`sweep.rs` builds the installation): a plugin run of a project that signs a
//! message, asks Discord with the profile's token and reads an exchange; a transfer; a new master password, a new
//! recovery key, a backup; the export of every set; «Show key» of every wallet and of the accounts; the reads of the
//! screens; then every place of the installation goes into the haystack.

use std::sync::Arc;

use obsyd_core::commands::{AuditRequest, audit_with};
use obsyd_core::commands::{
    ChainKey, ExportRequest, LogQuery, PickedExport, ProjectInput, ProjectStatus, SetChoice,
    change_password_with, create_project_with, exchange_card_with, export_with,
    issue_recovery_key_with, list_exchanges_with, list_plugins_with, list_profiles_with,
    list_proxies_with, list_wallets_with, log_events_with, pick_export_with, profile_page_with,
    proxy_form_with, reveal_account_with, reveal_wallet_key_with, write_backup_with,
};
use obsyd_core::db::{ALL_SETS, Gate, Plugins, RunPlugin, set_def};
use obsyd_core::limits::LimitInput;
use obsyd_core::notify::{Lang, notice_of};
use obsyd_core::runs::Permit;
use obsyd_core::signer::exchange::ExchangeId;
use obsyd_core::vault::{Clock, PasswordInput, SystemClock};

use super::evm::PASSWORD;
use super::leak::Secret;
use super::leak_places::{database_values, plugin_console, sidecar_output, sidecar_usage};
use super::sweep::{NEW_PASSWORD, World};
use super::sweep_keys::key_secret;
use super::transfer::{send, transfer};

const MANIFEST: &str = r#"{
  "id": "sweep",
  "version": "1.0.0",
  "description": "Signs in, asks Discord with the account's token and reads an exchange (Z03)",
  "entry": "src/index.ts",
  "kind": "task",
  "sdk": 1,
  "requests": ["network", "signing", "exchange"],
  "hosts": ["discord.com"],
  "steps": ["check"]
}"#;

const SOURCE: &str = r#"import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  console.log(`target ${JSON.stringify(ctx.target)}`);
  console.log(`accounts ${JSON.stringify(await ctx.account.list())}`);
  const signed = await ctx.sign.evmMessage("Sign in to example.org");
  console.log(`signature ${signed.signature}`);
  const me = await ctx.http.fetch({ url: "https://discord.com/api/users/@me", auth: { account: "discord" } });
  console.log(`discord ${me.status} ${me.body} ${JSON.stringify(me.headers ?? {})}`);
  console.log(`balances ${JSON.stringify(await ctx.exchange.balances("binance"))}`);
  await ctx.log.step("check", "ok");
}
"#;

/// The run book tells every status, new line and end to its listeners; the ends are worded as the notices.
fn listen(world: &World) {
    let book = &world.bench.bench.book;
    let heard = Arc::clone(&world.heard);
    book.on_change(move |run, status| {
        heard
            .lock()
            .expect("heard")
            .push(format!("RunsChanged {run} {status:?}"));
    });
    let heard = Arc::clone(&world.heard);
    book.on_log(move |run| {
        heard
            .lock()
            .expect("heard")
            .push(format!("RunLogged {run}"))
    });
    let heard = Arc::clone(&world.heard);
    book.on_end(move |end| {
        let mut heard = heard.lock().expect("heard");
        heard.push(format!("{end:?}"));
        for lang in [Lang::En, Lang::Ru] {
            heard.push(format!("{:?}", notice_of(end, lang)));
        }
    });
}

fn plugin_run(world: &mut World) {
    let input = ProjectInput {
        name: "Airdrop Z".to_owned(),
        description: String::new(),
        chains: vec![ChainKey::Evm],
        status: ProjectStatus::Active,
    };
    let project = world
        .on("new project", |v| create_project_with(v, &input))
        .expect("creates");
    let files = [("manifest.json", MANIFEST), ("src/index.ts", SOURCE)];
    let source = world.bench.package("sweep-plugin", &files);
    let installed = world.bench.install(&source, None).expect("installs");
    world.bench.enable(&installed);
    let current = Plugins::new(world.database())
        .get(&installed.plugin_id)
        .expect("the plugin");
    let permit = Permit {
        project_id: Some(project),
        limits: LimitInput::defaults(),
        wallet_ids: vec![world.bench.bench.wallet.clone()],
        allow: Vec::new(),
        plugin: Some(RunPlugin {
            plugin_id: current.id,
            code_hash: current.code_hash,
        }),
    };
    let (book, database) = (Arc::clone(&world.bench.bench.book), world.database());
    let run = world
        .on_debug("run permit", |v| {
            book.approve(v, &database, &permit, SystemClock.now_ms())
        })
        .expect("allows the run");
    world.bench.run(&run).expect("runs");
    world.runs.push(run);
}

fn settings(world: &mut World) {
    world
        .on_debug("password change", |v| {
            change_password_with(v, PASSWORD.to_owned(), NEW_PASSWORD.to_owned())
        })
        .expect("changes the password");
    let issued = world
        .showing("recovery key", |v| {
            issue_recovery_key_with(v, NEW_PASSWORD.to_owned())
        })
        .expect("issues a key");
    let text = serde_json::to_value(&issued).expect("serializes")["value"]
        .as_str()
        .expect("the key")
        .to_owned();
    for (name, secret) in [
        ("the recovery key", text.as_str()),
        ("the first master password", PASSWORD),
        ("the new master password", NEW_PASSWORD),
    ] {
        world.secrets.push(Secret::text(name, secret));
    }
    let file = world.bench.scratch.file("obsyd-backup.obsyd");
    let password = PasswordInput::new(NEW_PASSWORD.to_owned());
    world
        .on_debug("backup", |v| write_backup_with(v, &password, &file))
        .expect("writes the backup");
}

/// Every set with its open columns into a folder of the installation's scratch; then every set with every column,
/// the secret ones confirmed, into a folder outside (what a confirmed export is for).
fn exports(world: &mut World) {
    let choice = |set, open_only: bool| SetChoice {
        set,
        rows: None,
        columns: Some(
            set_def(set)
                .columns
                .iter()
                .filter(|c| !open_only || matches!(c.gate, Gate::Open))
                .map(|c| c.key.to_owned())
                .collect(),
        ),
        period: None,
    };
    let open = ExportRequest {
        sets: ALL_SETS.iter().map(|set| choice(*set, true)).collect(),
    };
    let (inside, outside) = (
        world.bench.scratch.file("exports"),
        world.outside.file("exports"),
    );
    for folder in [&inside, &outside] {
        std::fs::create_dir_all(folder).expect("a folder for the export");
    }
    let picked = PickedExport::default();
    pick_export_with(&picked, Some(inside), true, "2026-12-05");
    world
        .on("open export", |v| {
            export_with(v, &picked, &open, None, None)
        })
        .expect("exports");
    let every = ExportRequest {
        sets: ALL_SETS.iter().map(|set| choice(*set, false)).collect(),
    };
    pick_export_with(&picked, Some(outside.clone()), true, "2026-12-05");
    let (password, word) = (Some(NEW_PASSWORD.to_owned()), Some("EXPORT".to_owned()));
    world
        .showing("confirmed export", |v| {
            export_with(v, &picked, &every, password, word)
        })
        .expect("exports the secrets");
    world.shown.add_files("confirmed export", &outside);
}

/// «Show key» of every wallet (each key becomes a secret of the sweep) and of the profile's accounts.
fn reveals(world: &mut World) -> Vec<Secret> {
    let wallets = world.on("wallets", list_wallets_with).expect("lists");
    let mut keys = Vec::new();
    for row in &wallets {
        let shown = world
            .showing("show key", |v| {
                reveal_wallet_key_with(v, &row.id, NEW_PASSWORD.to_owned())
            })
            .expect("shows the key");
        keys.push(key_secret(&row.chain, &shown.value));
    }
    for account in world.accounts.clone() {
        world
            .showing("show account secret", |v| {
                reveal_account_with(v, &account, NEW_PASSWORD.to_owned())
            })
            .expect("shows the secret");
    }
    keys
}

fn reads(world: &mut World) {
    world.on("profiles", list_profiles_with).expect("lists");
    let profile = world.profile.clone();
    let page = world
        .on("profile page", |v| profile_page_with(v, &profile))
        .expect("reads");
    if let Some(proxy) = page.proxy {
        world
            .on("proxy form", |v| proxy_form_with(v, &proxy.id))
            .expect("reads");
    }
    world.on("proxies", list_proxies_with).expect("lists");
    let vault = Arc::clone(&world.bench.bench.vault);
    let exchanges = list_exchanges_with(&vault);
    world.record("exchanges", exchanges).expect("lists");
    for id in ExchangeId::ALL {
        let card = exchange_card_with(&vault, id.as_str());
        world.record("exchange accounts", card).expect("reads");
    }
    let database = world.database();
    let plugins = list_plugins_with(&database).expect("lists");
    world.hay.add_json("plugins", &plugins);
    let query = LogQuery {
        run: None,
        level: None,
        step: None,
        oldest_first: true,
        before: None,
        after: None,
    };
    world.hay.add_json(
        "journal",
        &log_events_with(&database, &query).expect("reads"),
    );
    let audit = audit_with(&database, &AuditRequest { before: None }).expect("reads");
    world.hay.add_json("audit", &audit);
}

fn places(world: &mut World) {
    let database = world.database();
    database_values(&mut world.hay, &database);
    let installation = world.bench.bench.scratch.file("");
    world.hay.add_files("installation", &installation);
    let plugins = world.bench.scratch.file("");
    world
        .hay
        .add_files("plugins, browsers, exports, backup", &plugins);
    sidecar_output(&mut world.hay, &world.bench.sidecar);
    let runs: Vec<&str> = world.runs.iter().map(String::as_str).collect();
    plugin_console(&mut world.hay, &world.bench.sidecar, &runs);
    sidecar_usage(&mut world.hay, &world.bench.sidecar);
    let heard = world.heard.lock().expect("heard").join("\n");
    world.hay.add_text("run listeners and notices", &heard);
}

/// Runs the rest of the sweep; returns the keys of every wallet as secrets.
pub fn go_on(world: &mut World) -> Vec<Secret> {
    listen(world);
    plugin_run(world);
    let sent = send(
        &world.bench.bench,
        &world.bench.sidecar,
        &transfer(&world.bench.bench, "ETH", "0.40"),
    );
    world.hay.add_debug("transfer", &sent);
    settings(world);
    exports(world);
    let keys = reveals(world);
    reads(world);
    places(world);
    keys
}
