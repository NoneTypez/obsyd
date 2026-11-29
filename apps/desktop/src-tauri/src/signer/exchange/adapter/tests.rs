//! The signing of an own exchange adapter (E09, ADR 0091) against `adapter_vectors.json`, written by
//! `tools/checks/adapter-sign.ts` with node:crypto, and the reads the core refuses. All keys are fictional.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Value, json};

use super::*;
use crate::signer::exchange::SignError;
use crate::vault::{
    KdfParams, KdfPolicy, ManualClock, MemoryStore, PasswordInput, SecretBytes, SecretId, Vault,
};

type TestVault = Vault<MemoryStore, ManualClock>;

const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Case {
    name: String,
    host: String,
    signing: Value,
    path: String,
    query: Vec<(String, String)>,
    api_key: String,
    secret: String,
    now_ms: u64,
    expected: Expected,
}

#[derive(Deserialize)]
struct Expected {
    url: String,
    headers: BTreeMap<String, String>,
}

fn cases() -> Vec<Case> {
    let file: Value =
        serde_json::from_str(include_str!("../adapter_vectors.json")).expect("the vectors parse");
    serde_json::from_value(file["vectors"].clone()).expect("cases")
}

fn vault_with(api_key: &str, secret: &str) -> (TestVault, SecretId) {
    let mut vault = Vault::new(
        MemoryStore::new(),
        ManualClock::new(1_000),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    vault
        .create(&PasswordInput::new("fictional-pass-1234".to_owned()))
        .expect("creates");
    let id = vault
        .put_exchange_credentials(api_key, SecretBytes::new(secret.as_bytes().to_vec()), None)
        .expect("stores");
    (vault, id)
}

fn manifest(host: &str, path: &str, signing: &Value) -> Value {
    json!({
        "kind": "adapter",
        "hosts": [host],
        "exchange": { "name": "Fictional", "reads": [{ "method": "GET", "path": path }], "signing": signing }
    })
}

fn read(path: &str, query: &[(&str, &str)]) -> AdapterRead {
    AdapterRead {
        method: "GET".to_owned(),
        path: path.to_owned(),
        query: query
            .iter()
            .map(|(n, v)| ((*n).to_owned(), (*v).to_owned()))
            .collect(),
    }
}

#[test]
fn every_vector_is_signed_as_node_signs_it() {
    let all = cases();
    assert!(all.len() >= 4);
    for case in all {
        let spec = AdapterSpec::from_manifest(&manifest(&case.host, &case.path, &case.signing))
            .unwrap_or_else(|e| panic!("{}: {e:?}", case.name));
        let (mut vault, id) = vault_with(&case.api_key, &case.secret);
        let pairs: Vec<(&str, &str)> = case
            .query
            .iter()
            .map(|(n, v)| (n.as_str(), v.as_str()))
            .collect();
        let signed = sign_adapter(
            &spec,
            &mut vault,
            id,
            &read(&case.path, &pairs),
            case.now_ms,
        )
        .unwrap_or_else(|e| panic!("{}: {e:?}", case.name));
        assert_eq!(signed.url, case.expected.url, "{}", case.name);
        assert_eq!(signed.headers, case.expected.headers, "{}", case.name);
        assert_eq!(signed.body, None);
    }
}

fn first() -> (AdapterSpec, TestVault, SecretId) {
    let case = cases().remove(0);
    let spec = AdapterSpec::from_manifest(&manifest(&case.host, &case.path, &case.signing))
        .expect("the spec");
    let (vault, id) = vault_with(&case.api_key, &case.secret);
    (spec, vault, id)
}

#[test]
fn only_a_listed_get_read_is_signed() {
    let (spec, mut vault, id) = first();
    let other = sign_adapter(&spec, &mut vault, id, &read("/api/v1/withdraw", &[]), 1);
    assert_eq!(other, Err(SignError::OperationNotAllowed));
    let mut post = read("/api/v1/balance", &[]);
    post.method = "POST".to_owned();
    assert_eq!(
        sign_adapter(&spec, &mut vault, id, &post, 1),
        Err(SignError::OperationNotAllowed)
    );
}

#[test]
fn the_adapter_cannot_write_the_fields_of_the_scheme_or_odd_text() {
    let (spec, mut vault, id) = first();
    for pairs in [
        vec![("a b", "1")],
        vec![("a", "line\nbreak")],
        vec![("", "1")],
        vec![("a\u{7f}", "1")],
    ] {
        assert_eq!(
            sign_adapter(&spec, &mut vault, id, &read("/api/v1/balance", &pairs), 1),
            Err(SignError::MalformedRequest),
            "{pairs:?}"
        );
    }
    let binance = cases().remove(1);
    let spec =
        AdapterSpec::from_manifest(&manifest(&binance.host, &binance.path, &binance.signing))
            .expect("the spec");
    let own = read(&binance.path, &[("signature", "x")]);
    assert_eq!(
        sign_adapter(&spec, &mut vault, id, &own, 1),
        Err(SignError::MalformedRequest)
    );
}

#[test]
fn a_manifest_the_core_cannot_read_gives_no_spec() {
    let case = cases().remove(0);
    let good = manifest(&case.host, &case.path, &case.signing);
    assert!(AdapterSpec::from_manifest(&good).is_ok());
    let mut changes: Vec<Value> = Vec::new();
    for (pointer, value) in [
        ("/kind", json!("task")),
        ("/hosts", json!(["a.example", "b.example"])),
        ("/hosts", json!(["*.acme.example"])),
        ("/exchange/reads/0/method", json!("POST")),
        ("/exchange/reads/0/path", json!("/a/../b")),
        ("/exchange/signing/algorithm", json!("md5")),
        (
            "/exchange/signing/prehash",
            json!(["timestamp", "timestamp"]),
        ),
        ("/exchange/signing/signature", json!("header:X-TS")),
        ("/exchange/signing/extra", json!(1)),
    ] {
        let mut bad = good.clone();
        let (parent, key) = pointer.rsplit_once('/').expect("a pointer");
        bad.pointer_mut(parent).expect("the parent")[key] = value;
        changes.push(bad);
    }
    for bad in changes {
        assert!(AdapterSpec::from_manifest(&bad).is_err(), "{bad}");
    }
}
