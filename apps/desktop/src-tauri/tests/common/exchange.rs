//! Shared by the exchange tests (E01): the fictional accounts the stub exchange knows, the expected results of the
//! recorded answers, and every form a secret could take on the wire.

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use obsyd_core::commands::{KeyPermissions, SpotBalance};
use obsyd_core::signer::exchange::ExchangeId;
use serde_json::{Value, json};

use super::node::repository;

/// Per exchange: an account that reads (`ok`) and one whose key lacks a permission (`np`).
pub fn stub_accounts(passphrase: &str) -> String {
    stub_accounts_of(&|_| passphrase.to_owned())
}

/// The fictional accounts of the stub exchange, each exchange with its own passphrase (Z03 tells OKX's from KuCoin's).
pub fn stub_accounts_of(passphrase_of: &dyn Fn(ExchangeId) -> String) -> String {
    let accounts: Vec<Value> = ExchangeId::ALL
        .into_iter()
        .flat_map(|id| {
            [("ok", "ok"), ("np", "noPermission"), ("sub", "ok")].map(|(tag, scenario)| {
                json!({
                    "apiKey": format!("fictional-{}-key-{tag}", id.as_str()),
                    "secret": format!("fictional-{}-secret-{tag}", id.as_str()),
                    "passphrase": passphrase_of(id),
                    "scenario": scenario,
                })
            })
        })
        .collect();
    Value::Array(accounts).to_string()
}

fn fixture(id: ExchangeId) -> Value {
    let path = repository()
        .join("packages/sidecar/test/fixtures/exchanges")
        .join(format!("{}.json", id.as_str()));
    let text = std::fs::read_to_string(path).expect("the recorded answers");
    serde_json::from_str(&text).expect("parses")
}

/// The permissions and balances the recorded answers of `id` must give.
pub fn expected(id: ExchangeId) -> (KeyPermissions, Vec<SpotBalance>) {
    let expected = &fixture(id)["expected"];
    let permissions = &expected["permissions"];
    let permissions = KeyPermissions {
        read: permissions["read"].as_bool().expect("read"),
        spot: permissions["spot"].as_bool(),
        withdraw: permissions["withdraw"].as_bool(),
    };
    let text = |row: &Value, name: &str| row[name].as_str().expect(name).to_owned();
    let balances = expected["balances"]
        .as_array()
        .expect("balances")
        .iter()
        .map(|row| SpotBalance {
            asset: text(row, "asset"),
            free: text(row, "free"),
            locked: text(row, "locked"),
        })
        .collect();
    (permissions, balances)
}

/// The funding account of the recording (E10: OKX and KuCoin), none elsewhere.
pub fn funding(id: ExchangeId) -> Vec<SpotBalance> {
    let text = |row: &Value, name: &str| row[name].as_str().expect(name).to_owned();
    fixture(id)["expected"]["funding"]
        .as_array()
        .map(|rows| {
            rows.iter()
                .map(|row| SpotBalance {
                    asset: text(row, "asset"),
                    free: text(row, "free"),
                    locked: text(row, "locked"),
                })
                .collect()
        })
        .unwrap_or_default()
}

fn percent_encoded(text: &str) -> String {
    text.bytes()
        .map(|byte| {
            if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
                char::from(byte).to_string()
            } else {
                format!("%{byte:02X}")
            }
        })
        .collect()
}

/// The secret in every form it could take on the wire.
pub fn derivatives(secret: &str) -> Vec<String> {
    let hex: String = secret.bytes().map(|byte| format!("{byte:02x}")).collect();
    vec![
        secret.to_owned(),
        hex.clone(),
        hex.to_uppercase(),
        STANDARD.encode(secret),
        URL_SAFE_NO_PAD.encode(secret),
        percent_encoded(secret),
        serde_json::to_string(secret).expect("json"),
    ]
}
