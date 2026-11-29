//! PL03 criteria 1 and 2 on the real sidecar, the system Chrome and a vault on files: a plugin run opens a sign-in
//! page of `x.com` (a local site behind the profile's SOCKS5 proxy with a login), the host types the login and the
//! password of the profile's Twitter account, the plugin sends the form and reads the answer. The password comes from
//! the vault through the core's one answer to `account_password`, reaches the site, and nothing else: not the plugin,
//! not its printed lines, not the run's log, the audit log or the sidecar's own log, not the profile's browser folder.

mod common;

use std::fs;
use std::path::Path;
use std::time::Duration;

use common::browser_site::{FormSite, form_site};
use common::plugin::{PluginBench, plugin_bench};
use common::proxy::socks5_to;
use obsyd_core::db::{
    ActivityLog, NewAccount, NewProfile, NewProxy, ProfileAccounts, Profiles, Proxies, RunStatus,
    Runs, Wallets,
};
use obsyd_core::vault::{SecretBytes, SecretKind};
use serde_json::json;

const PASSWORD: &str = "fictional-twitter-pass-7Qw";
const PROXY_LOGIN: &str = "user14";
const PROXY_PASSWORD: &str = "harbor-lamp-42";

const MANIFEST: &str = r#"{
  "id": "browser-sign-in",
  "version": "1.0.0",
  "description": "Signs in on x.com with the profile's Twitter account (PL03)",
  "entry": "src/index.ts",
  "kind": "task",
  "sdk": 1,
  "requests": ["browser"],
  "hosts": ["x.com"],
  "steps": ["login"]
}"#;

const SOURCE: &str = r##"import type { PluginContext } from "@obsyd/plugin-sdk";

const codeOf = (error: unknown) => (error as { code?: string }).code;

export default async function run(ctx: PluginContext): Promise<void> {
  const page = await ctx.browser.open();
  await page.goto("https://x.com/login");
  await page.fillAccount("#login", "twitter", "login");
  await page.fillAccount("#password", "twitter", "password");
  await page.fill("#name", "Farm 014");
  console.log(`password field [${await page.text("#password")}]`);
  console.log(`form [${await page.text("form")}]`);
  await page.fillAccount("#password", "email", "password").catch((e) => console.log(`email ${codeOf(e)}`));
  await page.click("#send");
  await page.waitFor("#result");
  console.log(`answer ${await page.text("#result")}`);
  await ctx.log.step("login", "ok");
}
"##;

struct Scene {
    bench: PluginBench,
    site: FormSite,
    profile: String,
    run: String,
    lines: Vec<String>,
}

/// The bench's wallet in a profile behind a SOCKS5 proxy to `port`, with Twitter and e-mail accounts with passwords.
fn profile_with_password(bench: &PluginBench, port: u16) -> String {
    let vault = &bench.bench.vault;
    let put = |kind: SecretKind, text: &str| {
        let bytes = SecretBytes::new(text.as_bytes().to_vec());
        vault.call(|v| v.put(kind, bytes)).0.expect("stores")
    };
    let proxy_secret = put(SecretKind::ProxyPassword, PROXY_PASSWORD);
    let database = bench.database();
    let proxy = Proxies::new(database.clone())
        .add(NewProxy {
            scheme: "socks5".to_owned(),
            host: "127.0.0.1".to_owned(),
            port,
            login: Some(PROXY_LOGIN.to_owned()),
            secret_id: Some(proxy_secret),
        })
        .expect("a proxy");
    let profile = Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 014".to_owned(),
            group_id: None,
            proxy_id: Some(proxy),
            notes: String::new(),
        })
        .expect("a profile");
    let accounts = ProfileAccounts::new(database.clone());
    for (kind, login, secret) in [
        ("twitter", "farm014", PASSWORD),
        ("email", "farm014@example.org", "fictional-mail-pass"),
    ] {
        let secret_id = Some(put(SecretKind::AccountPassword, secret));
        let account = NewAccount {
            profile_id: profile.clone(),
            kind: kind.to_owned(),
            login: login.to_owned(),
            secret_id,
        };
        accounts.add(account).expect("an account");
    }
    Wallets::new(database)
        .assign(&bench.bench.wallet, Some(&profile))
        .expect("assigns");
    profile
}

fn console(bench: &PluginBench, run: &str) -> Vec<String> {
    let answer = bench
        .sidecar
        .call(
            "plugin.console",
            json!({ "runId": run }),
            Duration::from_secs(5),
        )
        .expect("the short log");
    answer["targets"][0]["lines"]
        .as_array()
        .expect("lines")
        .iter()
        .map(|line| line.as_str().expect("text").trim_end().to_owned())
        .collect()
}

fn scene() -> Scene {
    let bench = plugin_bench(true);
    let site = form_site();
    let (port, _) = socks5_to(PROXY_LOGIN, PROXY_PASSWORD, Some(site.port));
    let profile = profile_with_password(&bench, port);
    let files = [("manifest.json", MANIFEST), ("src/index.ts", SOURCE)];
    let installed = bench
        .install(&bench.package("browser-sign-in", &files), None)
        .expect("installs");
    bench.enable(&installed);
    let wallets = std::slice::from_ref(&bench.bench.wallet);
    let run = bench.allow_run(&installed, wallets, Vec::new());
    bench.run(&run).expect("runs");
    let lines = console(&bench, &run);
    Scene {
        bench,
        site,
        profile,
        run,
        lines,
    }
}

impl Scene {
    fn line(&self, prefix: &str) -> String {
        let found = self.lines.iter().find(|line| line.starts_with(prefix));
        let line = found.unwrap_or_else(|| panic!("no `{prefix}` in {:?}", self.lines));
        line[prefix.len()..].trim().to_owned()
    }
}

/// Every file under a folder, as bytes.
fn files_of(dir: &Path) -> Vec<Vec<u8>> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .flat_map(|entry| {
            let path = entry.path();
            if path.is_dir() {
                files_of(&path)
            } else {
                fs::read(&path).into_iter().collect()
            }
        })
        .collect()
}

#[test]
fn the_host_signs_in_with_the_account_and_only_the_site_gets_the_password() {
    let scene = scene();
    let run = Runs::new(scene.bench.database())
        .get(&scene.run)
        .expect("the run");
    assert_eq!(run.status, RunStatus::Done, "{:?}", scene.lines);
    let forms = scene.site.forms.lock().expect("the site").clone();
    let sent = format!("name=Farm+014&login=farm014&password={PASSWORD}");
    assert_eq!(forms, [sent]);
    assert_eq!(scene.line("answer "), "thanks Farm 014");
    assert_eq!(scene.line("password field "), "[]");
    assert_eq!(scene.line("email "), "hostNotAllowed");
    for line in &scene.lines {
        assert!(!line.contains(PASSWORD), "the plugin printed {line}");
    }
    let events = Runs::new(scene.bench.database())
        .events(&scene.run)
        .expect("reads");
    assert!(events.iter().all(|event| !event.message.contains(PASSWORD)));
    let audit = ActivityLog::new(scene.bench.database())
        .recent(200)
        .expect("reads");
    assert!(audit.iter().all(|entry| !entry.details.contains(PASSWORD)));
    let stderr = scene.bench.sidecar.stderr_tail();
    assert!(stderr.iter().all(|line| !line.contains(PASSWORD)));
    let traffic = String::from_utf8_lossy(&scene.bench.tap.lock().expect("tap")).into_owned();
    assert_eq!(
        traffic.matches(PASSWORD).count(),
        1,
        "only the core's one answer to account_password carries it"
    );
}

#[test]
fn the_profile_s_browser_keeps_its_own_folder_and_never_the_password() {
    let scene = scene();
    let folder = scene.bench.browsers.join(&scene.profile);
    let files = files_of(&folder);
    assert!(!files.is_empty(), "the profile's browser keeps its folder");
    let needle = PASSWORD.as_bytes();
    let holding = files
        .iter()
        .filter(|bytes| bytes.windows(needle.len()).any(|part| part == needle))
        .count();
    assert_eq!(holding, 0);
}
