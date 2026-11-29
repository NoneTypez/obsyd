//! E09 criterion 1 (ADR 0091): a test adapter connects an exchange the core does not know and passes the key
//! check, on the real sidecar, with nothing about that exchange in the core. The adapter (`adapter-sample`) and
//! its exchange (`api.example.org`, which checks the HMAC itself) are fixtures of the tests only. All keys are
//! fictional.

mod common;

use std::fs;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use obsyd_core::commands::{
    ADAPTER_SIGN_METHOD, AdapterCalls, AdapterSide, ConnectExchange, ExchangeError, ExchangeNode,
    InstallRequest, KeyPermissions, PluginPins, SpotBalance, VaultHandle, WithAdapters,
    adapter_sign_with, connect_checked_with, install_plugin_with,
};
use obsyd_core::db::{Exchanges, Plugins};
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
    fn connect(&self, secret: &str) -> Result<KeyPermissions, ExchangeError> {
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
        let node = WithAdapters {
            node: &NoBuiltins,
            side,
        };
        let request = ConnectExchange {
            exchange: ADAPTER.to_owned(),
            label: "Sample main".to_owned(),
            api_key: API_KEY.to_owned(),
            secret: Zeroizing::new(secret.to_owned()),
            passphrase: None,
        };
        connect_checked_with(&self.vault, &node, request)
            .0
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
