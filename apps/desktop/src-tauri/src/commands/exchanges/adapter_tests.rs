//! The key check of an own exchange through its adapter (E09, ADR 0091) with a stand-in sidecar that asks the core
//! to sign, as the real one does: the core signs only for a call it started, by the adapter's manifest, and reads
//! the rights the adapter answers. The real sidecar is in `tests/adapter_flow.rs`.

use std::cell::RefCell;
use std::path::Path;
use std::time::Duration;

use serde_json::{Value, json};
use zeroize::Zeroizing;

use super::*;
use crate::commands::VaultHandle;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{PluginInstall, Plugins};
use crate::sidecar::SidecarError;

const KEY: &str = "fictional-adapter-key-0001";
const SECRET: &str = "fictional-adapter-secret-0001";
const NOW: u64 = 1_795_000_000_000;

fn manifest() -> Value {
    json!({
        "id": "adapter-sample", "version": "0.1.0", "description": "x", "entry": "src/index.ts",
        "kind": "adapter", "sdk": 1, "requests": ["network", "exchange"], "hosts": ["api.sample.example"],
        "exchange": {
            "name": "Sample",
            "reads": [{ "method": "GET", "path": "/api/v1/key" }],
            "signing": {
                "algorithm": "hmac-sha256", "encoding": "hex",
                "timestamp": { "unit": "ms", "in": "header:X-TS" },
                "apiKey": "header:X-KEY", "signature": "header:X-SIGN",
                "prehash": ["timestamp", "method", "path", "query"]
            }
        }
    })
}

/// An installed adapter (on or off) and a connected account of its exchange; returns the account's id.
fn bench(enabled: bool) -> (Fixture, String, String) {
    let vault = opened();
    let (plugin, _) = vault.call(|v| {
        let database = v.store_mut().database();
        let plugins = Plugins::new(database);
        let installed = plugins
            .install(&PluginInstall {
                key: "adapter-sample".to_owned(),
                name: "Sample".to_owned(),
                version: "0.1.0".to_owned(),
                code_hash: "ab".repeat(32),
                manifest: manifest().to_string(),
            })
            .expect("installs");
        plugins
            .set_enabled(&installed.id, enabled)
            .expect("switches");
        Ok(installed.id)
    });
    let request = ConnectExchange {
        exchange: "adapter:adapter-sample".to_owned(),
        label: "Main".to_owned(),
        api_key: KEY.to_owned(),
        secret: Zeroizing::new(SECRET.to_owned()),
        passphrase: None,
    };
    let (account, _) = connect_with(&vault, request);
    (
        vault,
        plugin.expect("a plugin"),
        account.expect("connected"),
    )
}

/// The stand-in sidecar: on `adapter.call` it asks the core to sign `path`, keeps the signed request and answers
/// `outcome` with `value`.
fn sidecar<'a>(
    vault: &'a VaultHandle,
    calls: &'a AdapterCalls,
    path: &'a str,
    answer: Value,
    seen: &'a RefCell<Vec<Value>>,
) -> impl Fn(&str, Value, Duration) -> Result<Value, SidecarError> + 'a {
    move |method, params, _| {
        assert_eq!(method, "adapter.call");
        let ask = json!({ "callId": params["callId"], "method": "GET", "path": path, "query": [["scope", "spot"]] });
        let (signed, _) = adapter_sign_with(vault, calls, ask, NOW);
        seen.borrow_mut()
            .push(json!({ "params": params, "signed": signed.ok() }));
        Ok(answer.clone())
    }
}

fn check(
    vault: &VaultHandle,
    answer: Value,
    path: &str,
) -> (Result<KeyPermissions, ExchangeError>, Vec<Value>) {
    let calls = AdapterCalls::default();
    let seen = RefCell::new(Vec::new());
    let account = account_of(vault);
    let result = {
        let ask = sidecar(vault, &calls, path, answer, &seen);
        let side = AdapterSide {
            ask: &ask,
            root: Path::new("/fictional/plugins"),
            calls: &calls,
            now_ms: &|| NOW,
            via: None,
        };
        check_adapter_key_with(vault, &side, "adapter-sample", &account).0
    };
    assert!(calls.is_empty(), "the call is forgotten after it");
    (result, seen.into_inner())
}

fn account_of(vault: &VaultHandle) -> String {
    let (id, _) = vault.call(|v| {
        let database = v.store_mut().database();
        let accounts = crate::db::Exchanges::new(database).accounts_of("adapter:adapter-sample");
        Ok(accounts.expect("reads")[0].id.clone())
    });
    id.expect("an account")
}

const DONE: &str =
    r#"{"outcome":"done","code":null,"value":{"read":true,"spot":true,"withdraw":null}}"#;

#[test]
fn the_rights_come_from_the_adapter_after_the_core_signed_its_read() {
    let (vault, _, _) = bench(true);
    let (rights, seen) = check(
        &vault,
        serde_json::from_str(DONE).expect("json"),
        "/api/v1/key",
    );
    assert_eq!(
        rights,
        Ok(KeyPermissions {
            read: true,
            spot: Some(true),
            withdraw: None
        })
    );
    let params = &seen[0]["params"];
    assert_eq!(params["key"], "adapter-sample");
    assert_eq!(params["hash"], "ab".repeat(32));
    assert_eq!(params["operation"], "checkKey");
    assert_eq!(params["root"], "/fictional/plugins");
    let signed = &seen[0]["signed"];
    assert_eq!(
        signed["url"],
        "https://api.sample.example/api/v1/key?scope=spot"
    );
    assert_eq!(signed["headers"]["X-KEY"], KEY);
    assert_eq!(signed["headers"]["X-TS"], NOW.to_string());
    assert_eq!(signed["headers"]["X-SIGN"].as_str().map(str::len), Some(64));
    assert!(!seen[0].to_string().contains(SECRET));
}

#[test]
fn a_read_outside_the_manifest_is_not_signed() {
    let (vault, _, _) = bench(true);
    let (_, seen) = check(
        &vault,
        serde_json::from_str(DONE).expect("json"),
        "/api/v1/withdraw",
    );
    assert_eq!(seen[0]["signed"], Value::Null);
}

#[test]
fn a_call_the_core_did_not_start_is_not_signed() {
    let (vault, _, _) = bench(true);
    let calls = AdapterCalls::default();
    let ask = json!({ "callId": "00000000-0000-4000-8000-000000000000", "method": "GET", "path": "/api/v1/key" });
    let (signed, _) = adapter_sign_with(&vault, &calls, ask, NOW);
    assert!(signed.is_err());
}

#[test]
fn a_disabled_adapter_is_not_asked() {
    let (vault, _, _) = bench(false);
    let (rights, seen) = check(
        &vault,
        serde_json::from_str(DONE).expect("json"),
        "/api/v1/key",
    );
    assert_eq!(rights, Err(ExchangeError::Refused));
    assert!(seen.is_empty());
}

#[test]
fn the_adapter_s_failures_read_as_the_check_s() {
    let (vault, _, _) = bench(true);
    let cases = [
        (
            r#"{"outcome":"done","code":null,"value":{"read":false,"spot":null,"withdraw":null}}"#,
            ExchangeError::NoPermission,
        ),
        (
            r#"{"outcome":"done","code":null,"value":{"read":"yes"}}"#,
            ExchangeError::Refused,
        ),
        (
            r#"{"outcome":"failed","code":null,"value":null}"#,
            ExchangeError::InvalidKey,
        ),
        (
            r#"{"outcome":"failed","code":"network","value":null}"#,
            ExchangeError::Unreachable,
        ),
        (
            r#"{"outcome":"broken","code":null,"value":null}"#,
            ExchangeError::Refused,
        ),
    ];
    for (answer, expected) in cases {
        let (rights, _) = check(
            &vault,
            serde_json::from_str(answer).expect("json"),
            "/api/v1/key",
        );
        assert_eq!(rights, Err(expected), "{answer}");
    }
}

fn tested_at(vault: &VaultHandle, plugin: &str) -> Option<String> {
    let (row, _) = vault.call(|v| Ok(Plugins::new(v.store_mut().database()).get(plugin)));
    row.expect("open").expect("a row").tested_at
}

#[test]
fn a_passed_check_marks_the_adapter_tested_and_a_failed_one_does_not() {
    let (vault, plugin, _) = bench(true);
    let failed = r#"{"outcome":"failed","code":null,"value":null}"#;
    let _ = check(
        &vault,
        serde_json::from_str(failed).expect("json"),
        "/api/v1/key",
    );
    assert_eq!(tested_at(&vault, &plugin), None);
    let (rights, _) = check(
        &vault,
        serde_json::from_str(DONE).expect("json"),
        "/api/v1/key",
    );
    assert!(rights.is_ok());
    assert!(tested_at(&vault, &plugin).is_some_and(|at| at.ends_with('Z')));
}
