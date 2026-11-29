//! E09 criterion 1 (ADR 0091): a test adapter connects an exchange the core does not know and passes the key
//! check, on the real sidecar, with nothing about that exchange in the core. E09b criteria 1 and 2 (ADR 0092): its
//! balances come with the refresh, and a silent adapter makes its exchange «not responding». The adapter (`adapter-sample`) and
//! its exchange (`api.example.org`, which checks the HMAC itself) are fixtures of the tests only. All keys are
//! fictional.

mod common;

use std::fs;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use obsyd_core::commands::{
    ADAPTER_SIGN_METHOD, AdapterCalls, AdapterReport, AdapterSide, ConnectExchange, ExchangeError,
    ExchangeNode, ExchangeReport, ExchangeStatus, InstallRequest, KeyPermissions, NetMonitor,
    PluginPins, SourceStatus, SpotBalance, VaultHandle, WithAdapters, adapter_sign_with,
    connect_checked_with, install_plugin_with, list_exchanges_with, refresh_exchanges_with,
};
use obsyd_core::db::{ExchangeBalances, Exchanges, Plugins};
use obsyd_core::sidecar::rpc::{ErrorCode, RpcError};
use obsyd_core::sidecar::{Handler, Sidecar, SidecarError, Tap};
use obsyd_core::signer::exchange::ExchangeId;
use obsyd_core::vault::{Clock, SystemClock};
use serde_json::{Value, json};
use zeroize::Zeroizing;

use common::Scratch;
use common::adapter_site::{ExchangeSite, exchange_site};
use common::evm::opened_vault;
use common::node::repository;
use common::plugin::command;
use common::proxy::socks5_to;

const API_KEY: &str = "fictional-sample-key-4c1e";
const SECRET: &str = "fictional-sample-secret-9a7d";
const ADAPTER: &str = "adapter:adapter-sample";

/// The sidecar's requests the core serves here: only the reads of adapters.
struct Router {
    vault: Arc<VaultHandle>,
    calls: Arc<AdapterCalls>,
}

impl Handler for Router {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        if method != ADAPTER_SIGN_METHOD {
            return Err(RpcError::new(ErrorCode::MethodNotFound));
        }
        adapter_sign_with(&self.vault, &self.calls, params, SystemClock.now_ms()).0
    }
}

/// A stored asset: symbol, free and locked as raw digits with their decimals.
type Held = (String, (String, u32), (String, u32));

/// No built-in exchange is asked in these tests.
struct NoBuiltins;

impl ExchangeNode for NoBuiltins {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        panic!("a built-in exchange was asked")
    }

    fn balances(&self, _: ExchangeId, _: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        panic!("a built-in exchange was asked")
    }
}

struct Stand {
    vault: Arc<VaultHandle>,
    calls: Arc<AdapterCalls>,
    sidecar: Sidecar,
    tap: Tap,
    site: ExchangeSite,
    via: Value,
    root: std::path::PathBuf,
    plugin: String,
    _scratch: Scratch,
}

fn stand(enabled: bool) -> Stand {
    let scratch = Scratch::new();
    let vault = Arc::new(opened_vault(&scratch));
    let calls = Arc::new(AdapterCalls::default());
    let router = Router {
        vault: Arc::clone(&vault),
        calls: Arc::clone(&calls),
    };
    let tap: Tap = Arc::new(std::sync::Mutex::new(Vec::new()));
    let sidecar = Sidecar::start_tapped(command(true), Arc::new(router), Some(Arc::clone(&tap)))
        .expect("the sidecar starts");
    let site = exchange_site(API_KEY, SECRET);
    let (proxy, _) = socks5_to("fictional-login", "fictional-pass", Some(site.port));
    let via = json!({
        "scheme": "socks5", "host": "127.0.0.1", "port": proxy,
        "login": "fictional-login", "password": "fictional-pass"
    });
    let root = scratch.file("plugins");
    let database = vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let source = repository().join("packages/sidecar/test/fixtures/plugins/adapter-sample");
    let call = |method: &str, params: Value, wait: Duration| sidecar.call(method, params, wait);
    let request = InstallRequest {
        source: &source,
        root: &root,
        expected_hash: None,
    };
    let installed = install_plugin_with(&database, &call, &PluginPins::default(), &request)
        .expect("the adapter installs");
    Plugins::new(database)
        .set_enabled(&installed.plugin_id, enabled)
        .expect("switches");
    let plugin = installed.plugin_id;
    Stand {
        vault,
        calls,
        sidecar,
        tap,
        site,
        via,
        root,
        plugin,
        _scratch: scratch,
    }
}

impl Stand {
    /// Runs `flow` with the built-in exchanges refused and this stand's sidecar running the adapters.
    fn with_node<T>(&self, flow: impl FnOnce(&WithAdapters<'_, NoBuiltins>) -> T) -> T {
        let ask = |method: &str, params: Value, wait: Duration| -> Result<Value, SidecarError> {
            self.sidecar.call(method, params, wait)
        };
        let now = || SystemClock.now_ms();
        let side = AdapterSide {
            ask: &ask,
            root: &self.root,
            calls: &self.calls,
            now_ms: &now,
            via: Some(self.via.clone()),
        };
        flow(&WithAdapters {
            node: &NoBuiltins,
            side,
        })
    }

    fn refresh(&self, at: &str) -> ExchangeReport {
        self.with_node(|node| refresh_exchanges_with(&self.vault, node, None, at).0)
            .expect("refreshes")
    }

    fn connect(&self, secret: &str) -> Result<KeyPermissions, ExchangeError> {
        let request = ConnectExchange {
            exchange: ADAPTER.to_owned(),
            label: "Sample main".to_owned(),
            api_key: API_KEY.to_owned(),
            secret: Zeroizing::new(secret.to_owned()),
            passphrase: None,
        };
        self.with_node(|node| connect_checked_with(&self.vault, node, request).0)
            .map(|connected| connected.rights)
    }

    fn accounts(&self) -> usize {
        let database = self
            .vault
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        Exchanges::new(database)
            .accounts_of(ADAPTER)
            .expect("reads")
            .len()
    }

    /// The stored assets of the one account: symbol, free and locked as raw digits with their decimals.
    fn held(&self) -> Vec<Held> {
        let database = self
            .vault
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        let account = Exchanges::new(database.clone())
            .accounts_of(ADAPTER)
            .expect("reads")[0]
            .id
            .clone();
        let mut held: Vec<_> = ExchangeBalances::new(database)
            .of_account(&account)
            .expect("reads")
            .holdings
            .into_iter()
            .map(|h| (h.asset, h.free, h.locked))
            .collect();
        held.sort();
        held
    }

    fn status(&self) -> ExchangeStatus {
        let list = list_exchanges_with(&self.vault).0.expect("lists");
        let row = list.rows.into_iter().find(|row| row.exchange == ADAPTER);
        row.expect("the own exchange's row").status
    }

    fn seen(&self) -> Vec<String> {
        self.site.seen.lock().expect("not poisoned").clone()
    }

    fn traffic(&self) -> String {
        String::from_utf8_lossy(&self.tap.lock().expect("not poisoned")).into_owned()
    }

    fn tested_at(&self) -> Option<String> {
        let database = self
            .vault
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        Plugins::new(database)
            .get(&self.plugin)
            .expect("the plugin")
            .tested_at
    }
}

#[test]
fn a_test_adapter_connects_its_exchange_and_passes_the_key_check() {
    let stand = stand(true);
    let rights = stand.connect(SECRET);
    assert_eq!(
        rights,
        Ok(KeyPermissions {
            read: true,
            spot: Some(true),
            withdraw: Some(false)
        })
    );
    assert_eq!(stand.seen(), ["path /api/v1/key?scope=spot", "verdict ok"]);
    assert_eq!(stand.accounts(), 1);
    assert!(stand.tested_at().is_some(), "the adapter is marked tested");
    assert!(
        !stand.traffic().contains(SECRET),
        "the secret never reaches the sidecar"
    );
}

#[test]
fn a_wrong_secret_is_refused_by_the_exchange_and_nothing_stays() {
    let stand = stand(true);
    assert_eq!(
        stand.connect("fictional-wrong-secret-0000"),
        Err(ExchangeError::InvalidKey)
    );
    assert_eq!(
        stand.seen(),
        ["path /api/v1/key?scope=spot", "verdict refused"]
    );
    assert_eq!(
        stand.accounts(),
        0,
        "the account is removed with its record (Q73)"
    );
    assert_eq!(stand.tested_at(), None);
}

#[test]
fn an_adapter_that_is_off_connects_nothing_and_asks_nobody() {
    let stand = stand(false);
    assert_eq!(stand.connect(SECRET), Err(ExchangeError::Refused));
    assert!(stand.seen().is_empty());
    assert_eq!(stand.accounts(), 0);
}

fn core_sources(dir: &Path, found: &mut Vec<(String, String)>) {
    for entry in fs::read_dir(dir).expect("reads the folder").flatten() {
        let path = entry.path();
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_owned();
        if path.is_dir() {
            core_sources(&path, found);
        } else if name.ends_with(".rs") && !name.contains("tests") {
            found.push((
                path.display().to_string(),
                fs::read_to_string(&path).expect("reads"),
            ));
        }
    }
}

#[test]
fn the_core_knows_nothing_of_the_test_exchange() {
    let mut sources = Vec::new();
    core_sources(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
        &mut sources,
    );
    assert!(sources.len() > 100);
    for (path, text) in sources {
        for word in ["adapter-sample", "api.example.org", "X-SIGN", "/api/v1/key"] {
            assert!(!text.contains(word), "{path} names {word}");
        }
    }
}

const T1: &str = "2026-11-29T10:00:00Z";
const T2: &str = "2026-11-29T10:05:00Z";

fn digits(raw: &str, decimals: u32) -> (String, u32) {
    (raw.to_owned(), decimals)
}

#[test]
fn own_exchange_balances_come_with_the_refresh_and_a_silent_adapter_reads_down() {
    let mut stand = stand(true);
    stand.connect(SECRET).expect("connects");
    let monitor = NetMonitor::default();
    let read = stand.refresh(T1);
    let own = |whole| AdapterReport {
        exchange: ADAPTER.to_owned(),
        name: "Sample".to_owned(),
        whole,
    };
    assert_eq!(read.adapters, [own(true)]);
    let held = [
        ("ETH".to_owned(), digits("1", 18), digits("25", 1)),
        ("USDT".to_owned(), digits("125075", 2), digits("0", 0)),
    ];
    assert_eq!(stand.held(), held);
    assert_eq!(stand.status(), ExchangeStatus::Ok);
    let up = monitor.record_exchanges(&read, true, T1).expect("tells");
    let sample = |up: bool| SourceStatus {
        name: "Sample".to_owned(),
        up,
        last_ok: Some(T1.to_owned()),
    };
    assert_eq!(up.exchanges, [sample(true)]);
    assert!(stand.seen().contains(&"path /api/v1/balances".to_owned()));

    stand.site.stop();
    let silent = stand.refresh(T2);
    assert_eq!(silent.adapters, [own(false)]);
    assert_eq!(stand.held(), held, "the last data stay");
    assert_eq!(stand.status(), ExchangeStatus::Down);
    let down = monitor.record_exchanges(&silent, true, T2).expect("tells");
    assert_eq!(down.exchanges, [sample(false)]);
    assert!(!stand.traffic().contains(SECRET));
}
