//! Z03: one installation used the way a person uses it, on the real sidecar: keys of all six networks imported and
//! generated, a profile behind a proxy with a password, a Discord account with a token and a Twitter account with
//! a password, eight exchanges with their API secrets, an own RPC with a service key. `sweep_runs.rs` goes on with a
//! plugin run, a transfer, the settings, the backup and the export. What every step answers goes into `hay` (no
//! secret may be there); what shows a secret on purpose goes into `shown`. Every value is fictional.

use std::fmt::Debug;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use obsyd_core::commands::{
    AppVault, ChainKey, CheckedProxy, CheckedSource, EXCHANGE_CALL_TIMEOUT, GenerateWallets,
    NetMonitor, NewAccountRequest, NewProfileRequest, ProxyCheckTarget, ProxyDraft, SidecarChecker,
    SidecarExchanges, SourceDraft, SourceKeys, SourceMode, add_account_with, check_key_with,
    check_new_proxy_with, check_proxy_with, check_source_with, connect_exchange_with,
    create_profile_with, generate_with, import_text_with, resolve_sources_with,
    save_checked_proxy_with, save_source_with, source_answers,
};
use obsyd_core::db::Wallets;
use obsyd_core::signer::exchange::ExchangeId;
use serde::Serialize;
use serde_json::Value;
use zeroize::Zeroizing;

use super::Scratch;
use super::evm::{LocalNode, node_of};
use super::exchange::stub_accounts_of;
use super::exchange_bench::{Stub, key, request, signing, silent_origin, stub_policy};
use super::leak::{Haystack, Secret};
use super::plugin::{ExchangeSide, PluginBench, plugin_bench_with};
use super::plugin_site::{Site, site_as};
use super::proxy::socks5_to;
use super::sweep_keys::{import_lines, refused_line};

// check:secrets-allow: fictional secrets of the sweep, never real ones
pub const PROXY_PASSWORD: &str = "fictional-proxy-pass-z03-61";
pub const PROXY_LOGIN: &str = "user14";
// check:secrets-allow: fictional secrets of the sweep
pub const TOKEN: &str = "fictional-discord-token-z03-7d1";
// check:secrets-allow: fictional secrets of the sweep
pub const TWITTER_PASSWORD: &str = "fictional-twitter-pass-z03-2e";
// check:secrets-allow: fictional secrets of the sweep
pub const SOURCE_KEY: &str = "fictional-source-key-z03-41";
// check:secrets-allow: fictional passphrases of the sweep
pub const OKX_PASSPHRASE: &str = "fictional-okx-passphrase-z03";
// check:secrets-allow: fictional passphrases of the sweep
pub const KUCOIN_PASSPHRASE: &str = "fictional-kucoin-passphrase-z03";
pub const NEW_PASSWORD: &str = "fictional-pass-5678-z03";
pub const NOW: &str = "2026-12-05T10:00:00Z";

pub struct World {
    pub bench: PluginBench,
    pub stub: Stub,
    pub site: Site,
    pub node: LocalNode,
    /// Everything the application answered, wrote or told: no secret may be here.
    pub hay: Haystack,
    /// What shows a secret on purpose: «Show key», the issued recovery key, the confirmed export.
    pub shown: Haystack,
    /// A folder outside the installation for the confirmed export.
    pub outside: Scratch,
    /// The class 1 secrets that are not keys of wallets: exchange API secrets, the passwords, the refused line.
    pub secrets: Vec<Secret>,
    pub heard: Arc<Mutex<Vec<String>>>,
    pub profile: String,
    pub accounts: Vec<String>,
    pub runs: Vec<String>,
}

impl World {
    pub fn database(&self) -> obsyd_core::db::Database {
        self.bench.database()
    }

    /// Runs `work` in the vault; its answer (as the window gets it, and as `Debug` would print it) and the vault's
    /// events go into `hay` under `place`.
    pub fn on<T: Debug + Serialize>(
        &mut self,
        place: &str,
        work: impl FnOnce(&mut AppVault) -> T,
    ) -> T {
        let answer = self.on_debug(place, work);
        self.hay.add_json(place, &answer);
        answer
    }

    /// Like `on`, for an answer the window never gets (a core function without a command).
    pub fn on_debug<T: Debug>(&mut self, place: &str, work: impl FnOnce(&mut AppVault) -> T) -> T {
        let (answer, events) = self.bench.bench.vault.call(|v| Ok(work(v)));
        self.hay
            .add_debug(&format!("vault events of {place}"), &events);
        let answer = answer.expect("the vault answers");
        self.hay.add_debug(place, &answer);
        answer
    }

    /// For an answer that shows a secret on purpose: it goes into `shown` as the window gets it.
    pub fn showing<T: Serialize>(
        &mut self,
        place: &str,
        work: impl FnOnce(&mut AppVault) -> T,
    ) -> T {
        let (answer, events) = self.bench.bench.vault.call(|v| Ok(work(v)));
        self.hay
            .add_debug(&format!("vault events of {place}"), &events);
        let answer = answer.expect("the vault answers");
        self.shown.add_json(place, &answer);
        answer
    }

    /// Keeps the answer and the vault events of a flow that calls the vault itself.
    pub fn record<T: Debug, E: Debug>(&mut self, place: &str, (answer, events): (T, E)) -> T {
        self.hay
            .add_debug(&format!("vault events of {place}"), &events);
        self.hay.add_debug(place, &answer);
        answer
    }
}

fn keys(world: &mut World) {
    let mut lines = import_lines();
    lines.push(refused_line());
    let text = lines.join("\r\n");
    let mut progress = Vec::new();
    let report = world.on("import", |v| {
        import_text_with(v, &text, &AtomicBool::new(false), &mut |done, total| {
            progress.push((done, total));
        })
    });
    let report = report.expect("imports");
    assert_eq!((report.accepted, report.refused.len()), (6, 1));
    world.hay.add_debug("import progress", &progress);
    world
        .secrets
        .push(Secret::text("the refused key line", &refused_line()[2..]));
    for chain in [
        ChainKey::Evm,
        ChainKey::Bitcoin,
        ChainKey::Solana,
        ChainKey::Cosmos,
        ChainKey::Ton,
        ChainKey::Sui,
    ] {
        let request = GenerateWallets { chain, count: 1 };
        world
            .on("generation", |v| generate_with(v, &request))
            .expect("generates");
    }
}

fn checker(
    bench: &PluginBench,
) -> SidecarChecker<impl Fn(&str, Value) -> Result<Value, obsyd_core::sidecar::SidecarError> + '_> {
    SidecarChecker(move |method: &str, params| {
        bench.sidecar.call(method, params, Duration::from_secs(15))
    })
}

/// «Farm 014» behind a SOCKS5 proxy (to the local `discord.com`) checked and saved through the commands, with the
/// bench's wallet, a Discord account with a token and a Twitter account with a password.
fn profile(world: &mut World, proxy_port: u16) {
    let request = NewProfileRequest {
        name: "Farm 014".to_owned(),
        group_id: None,
        proxy_id: None,
        notes: String::new(),
    };
    world.profile = world
        .on("new profile", |v| create_profile_with(v, &request))
        .expect("creates");
    let draft = ProxyDraft {
        scheme: "socks5".to_owned(),
        host: "127.0.0.1".to_owned(),
        port: u32::from(proxy_port),
        login: Some(PROXY_LOGIN.to_owned()),
        password: Some(PROXY_PASSWORD.to_owned()),
    };
    let goal = ProxyCheckTarget {
        url: "https://discord.com/".to_owned(),
        timeout_ms: 10_000,
    };
    let (slot, vault) = (
        CheckedProxy::default(),
        Arc::clone(&world.bench.bench.vault),
    );
    let checked = check_new_proxy_with(&vault, &checker(&world.bench), &slot, &goal, draft);
    assert!(world.record("proxy check", checked).expect("checks").ok);
    let owner = world.profile.clone();
    let proxy = world.on("proxy save", |v| {
        save_checked_proxy_with(v, &slot, Some(&owner))
    });
    let proxy = proxy.expect("saves");
    let again = check_proxy_with(&vault, &checker(&world.bench), &goal, &proxy);
    assert!(
        world
            .record("stored proxy check", again)
            .expect("checks")
            .ok
    );
    for (kind, login, secret) in [
        ("discord", "farm014", TOKEN),
        ("twitter", "farm014_x", TWITTER_PASSWORD),
    ] {
        let request = NewAccountRequest {
            profile_id: owner.clone(),
            kind: kind.to_owned(),
            login: login.to_owned(),
            secret: Some(secret.to_owned()),
        };
        let id = world.on("new account", |v| add_account_with(v, request));
        world.accounts.push(id.expect("adds"));
    }
    Wallets::new(world.database())
        .assign(&world.bench.bench.wallet, Some(&owner))
        .expect("assigns");
}

/// The eight exchanges connected with their API secrets and checked through the sidecar and the stub exchange.
fn exchanges(world: &mut World) {
    let sidecar = &world.bench.sidecar;
    let ask = move |method: &str, params| sidecar.call(method, params, EXCHANGE_CALL_TIMEOUT);
    let node = SidecarExchanges::at(ask, &world.stub.origin.clone());
    let vault = Arc::clone(&world.bench.bench.vault);
    let mut found = Vec::new();
    for id in ExchangeId::ALL {
        let (api_key, secret) = key(id, "ok");
        let mut asked = request(id, &api_key, &secret);
        asked.passphrase = passphrase_of(id).map(Zeroizing::new);
        let (account, events) = connect_exchange_with(&vault, asked);
        let account = account.expect("connects");
        let checked = check_key_with(&vault, &node, &account);
        found.push((format!("{events:?}"), format!("{checked:?}")));
        let name = format!("the {} API secret", id.as_str());
        world
            .secrets
            .push(Secret::text(&name, &secret).beside(&[&api_key]));
    }
    for (events, checked) in found {
        world.hay.add_text("exchange connect events", &events);
        world.hay.add_text("exchange key check", &checked);
    }
    let (kucoin_key, _) = key(ExchangeId::Kucoin, "ok");
    world
        .secrets
        .push(Secret::text("the KuCoin passphrase", KUCOIN_PASSPHRASE).beside(&[&kucoin_key]));
}

/// BNB Chain read from an own RPC whose address takes the service key; the monitor asks it once.
fn source(world: &mut World) {
    let draft = SourceDraft {
        network: "evm:56".to_owned(),
        mode: SourceMode::Custom,
        rpc_url: Some(format!("{}/{{key}}", world.node.url)),
        api_key: Some(SOURCE_KEY.to_owned()),
    };
    let (slot, keys) = (CheckedSource::default(), SourceKeys::default());
    let checked = {
        let node = node_of(&world.bench.sidecar);
        let ask = |source: &obsyd_core::commands::Source| source_answers(&node, source);
        check_source_with(&world.bench.bench.vault, &ask, &slot, &keys, draft)
    };
    world.record("source check", checked).expect("answers");
    world
        .on("source save", |v| save_source_with(v, &slot, &keys))
        .expect("saves");
    let sources = resolve_sources_with(Some(&world.database()), &keys);
    let own: Vec<_> = sources
        .into_iter()
        .filter(|s| s.rpc_url.starts_with(&world.node.url))
        .collect();
    assert_eq!(own.len(), 1, "the own RPC is the source of BNB Chain");
    let monitor = NetMonitor::default();
    monitor.run_round(&own, &node_of(&world.bench.sidecar), NOW);
    world.hay.add_json("net status", &monitor.status());
}

/// OKX sends its passphrase as a header in clear (ADR 0028, «A+»); KuCoin's leaves the vault only as its HMAC.
fn passphrase_of(id: ExchangeId) -> Option<String> {
    match id {
        ExchangeId::Okx => Some(OKX_PASSPHRASE.to_owned()),
        ExchangeId::Kucoin => Some(KUCOIN_PASSPHRASE.to_owned()),
        _ => None,
    }
}

/// The installation of the sweep up to the runs (`sweep_runs::go_on` does the rest).
pub fn begin() -> World {
    let stub = Stub::start_with(&stub_accounts_of(&|id| {
        passphrase_of(id).unwrap_or_default()
    }));
    let silent = silent_origin();
    let bench = plugin_bench_with(true, |b| {
        let policy = stub_policy(&stub.origin, &silent);
        Some(ExchangeSide {
            origin: stub.origin.clone(),
            signing: signing(Arc::clone(&b.vault), Arc::clone(&b.book), policy),
        })
    });
    let site = site_as("services", r#"{"id":"1"}"#);
    let (proxy_port, _) = socks5_to(PROXY_LOGIN, PROXY_PASSWORD, Some(site.port));
    let mut world = World {
        bench,
        stub,
        site,
        node: LocalNode::of_chain(56),
        hay: Haystack::default(),
        shown: Haystack::default(),
        outside: Scratch::new(),
        secrets: Vec::new(),
        heard: Arc::default(),
        profile: String::new(),
        accounts: Vec::new(),
        runs: Vec::new(),
    };
    keys(&mut world);
    profile(&mut world, proxy_port);
    exchanges(&mut world);
    source(&mut world);
    world
}
