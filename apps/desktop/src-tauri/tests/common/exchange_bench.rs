//! The bench of the exchange tests (E01, E03): a vault on files, the real sidecar with a tap on its traffic and the
//! stub exchange that knows the fictional accounts and checks every signature the way the exchange does.

use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;

use obsyd_core::commands::{
    ConnectExchange, DbAccounts, EXCHANGE_CALL_TIMEOUT, SidecarExchanges, VaultHandle,
    connect_exchange_with,
};
use obsyd_core::sidecar::{Sidecar, SidecarError, Tap};
use obsyd_core::signer::exchange::{
    ExchangeId, SignError, SigningHandler, SigningPolicy, sign_request,
};
use obsyd_core::vault::{Clock, SystemClock, VaultState};
use serde_json::Value;
use zeroize::Zeroizing;

use super::Scratch;
use super::evm::opened_vault;
use super::exchange::stub_accounts;
use super::node::{dev_sidecar, node_path, repository};

pub const PASSPHRASE: &str = "fictional-passphrase-01";

/// The stub exchange, a Node process that knows the fictional accounts (the sidecar does not).
pub struct Stub {
    child: Child,
    pub origin: String,
}

impl Stub {
    pub fn start() -> Self {
        let script = repository().join("packages/sidecar/test/stub-exchange.ts");
        let mut child = Command::new(node_path())
            .arg(script)
            .env("STUB_ACCOUNTS", stub_accounts(PASSPHRASE))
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
            origin: format!("http://127.0.0.1:{port}"),
        }
    }
}

impl Drop for Stub {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub struct Bench {
    pub vault: Arc<VaultHandle>,
    pub sidecar: Sidecar,
    pub tap: Tap,
    pub stub: Stub,
    pub silent: String,
    _scratch: Scratch,
}

/// An origin where nothing listens: a port that was free a moment ago.
pub fn silent_origin() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").expect("binds");
    let port = listener.local_addr().expect("address").port();
    drop(listener);
    format!("http://127.0.0.1:{port}")
}

/// What the application wires (`commands/sidecar.rs`), with a policy for the stub instead of production.
pub fn signing(vault: Arc<VaultHandle>, policy: SigningPolicy) -> SigningHandler {
    SigningHandler::new(move |account, exchange, _run, request| {
        vault
            .call(|v| {
                if v.status()? != VaultState::Unlocked {
                    return Ok(Err(SignError::Locked));
                }
                let accounts = DbAccounts::new(v.store_mut().database());
                let now = SystemClock.now_ms();
                Ok(sign_request(
                    &accounts, v, &policy, now, account, exchange, request,
                ))
            })
            .0
            .unwrap_or(Err(SignError::Locked))
    })
}

pub fn bench_with(policy: impl FnOnce(&str, &str) -> SigningPolicy) -> Bench {
    let scratch = Scratch::new();
    let vault = Arc::new(opened_vault(&scratch));
    let stub = Stub::start();
    let silent = silent_origin();
    let handler = signing(Arc::clone(&vault), policy(&stub.origin, &silent));
    let tap: Tap = Arc::default();
    let sidecar = Sidecar::start_tapped(dev_sidecar(), Arc::new(handler), Some(Arc::clone(&tap)))
        .expect("the sidecar starts");
    Bench {
        vault,
        sidecar,
        tap,
        stub,
        silent,
        _scratch: scratch,
    }
}

pub fn stub_policy(stub: &str, silent: &str) -> SigningPolicy {
    let origins = ExchangeId::ALL
        .into_iter()
        .flat_map(|id| [(id, stub.to_owned()), (id, silent.to_owned())])
        .collect();
    SigningPolicy::new(origins)
}

pub fn bench() -> Bench {
    bench_with(stub_policy)
}

pub fn node<'a>(
    bench: &'a Bench,
    origin: &str,
) -> SidecarExchanges<impl Fn(&str, Value) -> Result<Value, SidecarError> + 'a> {
    let ask = move |method: &str, params| bench.sidecar.call(method, params, EXCHANGE_CALL_TIMEOUT);
    SidecarExchanges::at(ask, origin)
}

pub fn request(id: ExchangeId, api_key: &str, secret: &str) -> ConnectExchange {
    let passphrase = matches!(id, ExchangeId::Okx | ExchangeId::Kucoin)
        .then(|| Zeroizing::new(PASSPHRASE.to_owned()));
    ConnectExchange {
        exchange: id.as_str().to_owned(),
        label: "Main".to_owned(),
        api_key: api_key.to_owned(),
        secret: Zeroizing::new(secret.to_owned()),
        passphrase,
    }
}

pub fn connect(bench: &Bench, id: ExchangeId, api_key: &str, secret: &str) -> String {
    connect_exchange_with(&bench.vault, request(id, api_key, secret))
        .0
        .expect("connects")
}

pub fn key(id: ExchangeId, scenario: &str) -> (String, String) {
    let name = id.as_str();
    (
        format!("fictional-{name}-key-{scenario}"),
        format!("fictional-{name}-secret-{scenario}"),
    )
}
