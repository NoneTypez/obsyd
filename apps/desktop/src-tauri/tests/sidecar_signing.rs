//! Acceptance criterion 2 of T00f (ADR 0028): a private request of ccxt in the real sidecar is signed by the core
//! and accepted by a stub exchange; the exchange secret never appears in the sidecar's traffic. Keys are fictional.

mod common;

use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use common::node::{dev_sidecar, node_path, repository};
use obsyd_core::sidecar::rpc::{ErrorCode, RpcError};
use obsyd_core::sidecar::{Sidecar, SidecarError, Tap};
use obsyd_core::signer::exchange::{
    AccountKeys, CredentialSource, ExchangeId, SigningHandler, SigningPolicy, sign_request,
};
use obsyd_core::vault::{
    Clock, KdfParams, KdfPolicy, ManualClock, MemoryStore, PasswordInput, SecretBytes, SystemClock,
    Vault,
};
use serde_json::{Value, json};

const SECRET: &str = "fictional-exchange-secret-0001";
const OTHER_SECRET: &str = "fictional-other-secret-0002";
const API_KEY: &str = "fictional-api-key-0001";
const PASSPHRASE: &str = "fictional-passphrase-01";
const CALL: Duration = Duration::from_secs(30);
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

type TestVault = Vault<MemoryStore, ManualClock>;

struct Accounts(HashMap<String, AccountKeys>);

impl CredentialSource for Accounts {
    fn keys(&self, account: &str) -> Option<AccountKeys> {
        self.0.get(account).cloned()
    }
}

/// The stub exchange, a Node process that knows the fictional credentials (the sidecar does not).
struct Stub {
    child: Child,
    base_url: String,
}

impl Stub {
    fn start() -> Self {
        let script = repository()
            .join("packages")
            .join("sidecar")
            .join("test")
            .join("stub-exchange.ts");
        let mut child = Command::new(node_path())
            .arg(script)
            .env("STUB_SECRET", SECRET)
            .env("STUB_API_KEY", API_KEY)
            .env("STUB_PASSPHRASE", PASSPHRASE)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("the stub exchange starts");
        let mut line = String::new();
        BufReader::new(child.stdout.take().expect("stdout"))
            .read_line(&mut line)
            .expect("reads");
        let port = line.trim().strip_prefix("listening ").expect("port line");
        Self {
            child,
            base_url: format!("http://127.0.0.1:{port}"),
        }
    }
}

impl Drop for Stub {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct World {
    vault: Arc<Mutex<TestVault>>,
    sidecar: Sidecar,
    tap: Tap,
    stub: Stub,
}

/// Accounts `binance`, `bybit`, `okx` with the stub's secret and `bybit-foreign` with another secret.
fn world() -> World {
    let mut vault = Vault::new(
        MemoryStore::new(),
        ManualClock::new(1_000),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    vault
        .create(&PasswordInput::new("fictional-pass-1234".to_owned()))
        .expect("creates");
    let mut accounts = HashMap::new();
    let mut add = |name: &str, exchange: ExchangeId, secret: &str| {
        let passphrase =
            (exchange == ExchangeId::Okx).then(|| SecretBytes::new(PASSPHRASE.as_bytes().to_vec()));
        let id = vault
            .put_exchange_credentials(
                API_KEY,
                SecretBytes::new(secret.as_bytes().to_vec()),
                passphrase,
            )
            .expect("stores");
        let keys = AccountKeys {
            exchange,
            secret: id,
        };
        accounts.insert(name.to_owned(), keys);
    };
    add("binance", ExchangeId::Binance, SECRET);
    add("bybit", ExchangeId::Bybit, SECRET);
    add("okx", ExchangeId::Okx, SECRET);
    add("bybit-foreign", ExchangeId::Bybit, OTHER_SECRET);
    let vault = Arc::new(Mutex::new(vault));
    let signing_vault = Arc::clone(&vault);
    let stub = Stub::start();
    let policy = SigningPolicy::new(
        ExchangeId::ALL
            .into_iter()
            .map(|id| (id, stub.base_url.clone()))
            .collect(),
    );
    let handler = SigningHandler::new(move |account, exchange, request| {
        let mut vault = signing_vault.lock().unwrap_or_else(PoisonError::into_inner);
        sign_request(
            &Accounts(accounts.clone()),
            &mut *vault,
            &policy,
            SystemClock.now_ms(),
            account,
            exchange,
            request,
        )
    });
    let tap: Tap = Arc::default();
    let sidecar = Sidecar::start_tapped(dev_sidecar(), Arc::new(handler), Some(Arc::clone(&tap)))
        .expect("the sidecar starts");
    World {
        vault,
        sidecar,
        tap,
        stub,
    }
}

fn balance(world: &World, exchange: &str, account: &str) -> Result<Value, SidecarError> {
    let params = json!({"exchange": exchange, "account": account, "baseUrl": world.stub.base_url});
    world.sidecar.call("spike.privateBalance", params, CALL)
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
fn derivatives(secret: &str) -> Vec<String> {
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

#[test]
fn requests_signed_by_the_core_are_accepted_and_the_secret_never_reaches_the_sidecar() {
    let world = world();
    for exchange in ["binance", "bybit", "okx"] {
        let result = balance(&world, exchange, exchange);
        assert_eq!(result, Ok(json!({"accepted": true})), "{exchange}");
    }
    let traffic = String::from_utf8_lossy(&world.tap.lock().expect("tap")).into_owned();
    assert_eq!(traffic.matches("\"sign_exchange_request\"").count(), 3);
    let stderr = world.sidecar.stderr_tail().join("\n");
    for form in derivatives(SECRET) {
        assert!(
            !traffic.contains(&form),
            "the traffic contains the secret as {form}"
        );
        assert!(
            !stderr.contains(&form),
            "the stderr log contains the secret as {form}"
        );
    }
}

#[test]
fn the_stub_refuses_a_signature_made_with_another_secret() {
    let world = world();
    let result = balance(&world, "bybit", "bybit-foreign");
    assert_eq!(
        result,
        Err(SidecarError::Rpc(RpcError::new(ErrorCode::ExchangeRefused)))
    );
}

#[test]
fn a_locked_vault_signs_nothing() {
    let world = world();
    world
        .vault
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .lock();
    let result = balance(&world, "okx", "okx");
    assert_eq!(
        result,
        Err(SidecarError::Rpc(RpcError::new(ErrorCode::Locked)))
    );
}

#[test]
fn unknown_accounts_and_foreign_exchanges_come_back_as_typed_errors() {
    let world = world();
    let unknown = balance(&world, "binance", "nobody");
    assert_eq!(
        unknown,
        Err(SidecarError::Rpc(RpcError::new(ErrorCode::UnknownAccount)))
    );
    let foreign = balance(&world, "binance", "okx");
    assert_eq!(
        foreign,
        Err(SidecarError::Rpc(RpcError::new(
            ErrorCode::ExchangeMismatch
        )))
    );
}
