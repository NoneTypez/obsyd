//! E01 end to end (ADR 0059; T00f criterion 2, ADR 0028): accounts connected into a vault on files, the real
//! sidecar running ccxt, and a stub exchange that checks every signature the way the exchange does (node:crypto,
//! `packages/sidecar/test/stub-exchange.ts`) and answers from the recorded answers. Criterion 1: the secret never
//! reaches the sidecar; criterion 2: a bad key, a key without permission and a silent exchange are told apart;
//! criterion 3: every one of the eight exchanges. All keys are fictional.

mod common;

use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;

use common::Scratch;
use common::evm::opened_vault;
use common::exchange::{derivatives, expected, stub_accounts};
use common::node::{dev_sidecar, node_path, repository};
use obsyd_core::commands::{
    ConnectExchange, DbAccounts, EXCHANGE_CALL_TIMEOUT, ExchangeError, ExchangeNode,
    SidecarExchanges, VaultHandle, check_key_with, connect_checked_with, connect_exchange_with,
    list_exchanges_with, spot_balances_with,
};
use obsyd_core::sidecar::{Sidecar, SidecarError, Tap};
use obsyd_core::signer::exchange::{
    ExchangeId, SignError, SigningHandler, SigningPolicy, sign_request,
};
use obsyd_core::vault::{Clock, SystemClock, VaultState};
use serde_json::Value;
use zeroize::Zeroizing;

const PASSPHRASE: &str = "fictional-passphrase-01";

/// The stub exchange, a Node process that knows the fictional accounts (the sidecar does not).
struct Stub {
    child: Child,
    origin: String,
}

impl Stub {
    fn start() -> Self {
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

struct Bench {
    vault: Arc<VaultHandle>,
    sidecar: Sidecar,
    tap: Tap,
    stub: Stub,
    silent: String,
    _scratch: Scratch,
}

/// An origin where nothing listens: a port that was free a moment ago.
fn silent_origin() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").expect("binds");
    let port = listener.local_addr().expect("address").port();
    drop(listener);
    format!("http://127.0.0.1:{port}")
}

/// What the application wires (`commands/sidecar.rs`), with a policy for the stub instead of production.
fn signing(vault: Arc<VaultHandle>, policy: SigningPolicy) -> SigningHandler {
    SigningHandler::new(move |account, exchange, request| {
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

fn bench_with(policy: impl FnOnce(&str, &str) -> SigningPolicy) -> Bench {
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

fn stub_policy(stub: &str, silent: &str) -> SigningPolicy {
    let origins = ExchangeId::ALL
        .into_iter()
        .flat_map(|id| [(id, stub.to_owned()), (id, silent.to_owned())])
        .collect();
    SigningPolicy::new(origins)
}

fn bench() -> Bench {
    bench_with(stub_policy)
}

fn node<'a>(
    bench: &'a Bench,
    origin: &str,
) -> SidecarExchanges<impl Fn(&str, Value) -> Result<Value, SidecarError> + 'a> {
    let ask = move |method: &str, params| bench.sidecar.call(method, params, EXCHANGE_CALL_TIMEOUT);
    SidecarExchanges::at(ask, origin)
}

fn request(id: ExchangeId, api_key: &str, secret: &str) -> ConnectExchange {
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

fn connect(bench: &Bench, id: ExchangeId, api_key: &str, secret: &str) -> String {
    connect_exchange_with(&bench.vault, request(id, api_key, secret))
        .0
        .expect("connects")
}

fn key(id: ExchangeId, scenario: &str) -> (String, String) {
    let name = id.as_str();
    (
        format!("fictional-{name}-key-{scenario}"),
        format!("fictional-{name}-secret-{scenario}"),
    )
}

#[test]
fn every_exchange_reports_its_permissions_and_exact_balances() {
    let bench = bench();
    let node = node(&bench, &bench.stub.origin);
    for id in ExchangeId::ALL {
        let (api_key, secret) = key(id, "ok");
        let account = connect(&bench, id, &api_key, &secret);
        let (permissions, balances) = expected(id);
        let checked = check_key_with(&bench.vault, &node, &account).0;
        assert_eq!(checked, Ok(permissions), "{}", id.as_str());
        let read = spot_balances_with(&bench.vault, &node, &account).0;
        assert_eq!(read, Ok(balances), "{}", id.as_str());
    }
}

#[test]
fn a_wrong_secret_and_a_key_without_read_are_told_apart() {
    let bench = bench();
    let node = node(&bench, &bench.stub.origin);
    for id in ExchangeId::ALL {
        let (api_key, _) = key(id, "ok");
        let wrong = connect(&bench, id, &api_key, "fictional-other-secret-0002");
        let refused = check_key_with(&bench.vault, &node, &wrong).0;
        assert_eq!(refused, Err(ExchangeError::InvalidKey), "{}", id.as_str());
        let (api_key, secret) = key(id, "np");
        let denied = connect(&bench, id, &api_key, &secret);
        let checked = check_key_with(&bench.vault, &node, &denied).0;
        assert_eq!(checked, Err(ExchangeError::NoPermission), "{}", id.as_str());
    }
}

#[test]
fn a_silent_exchange_is_unreachable() {
    let bench = bench();
    let node = node(&bench, &bench.silent);
    for id in ExchangeId::ALL {
        let (api_key, secret) = key(id, "ok");
        let account = connect(&bench, id, &api_key, &secret);
        let checked = check_key_with(&bench.vault, &node, &account).0;
        assert_eq!(checked, Err(ExchangeError::Unreachable), "{}", id.as_str());
    }
}

#[test]
fn the_secret_and_the_kucoin_passphrase_never_reach_the_sidecar() {
    let bench = bench();
    let node = node(&bench, &bench.stub.origin);
    for id in ExchangeId::ALL {
        let (api_key, secret) = key(id, "ok");
        let account = connect(&bench, id, &api_key, &secret);
        check_key_with(&bench.vault, &node, &account)
            .0
            .expect("checks");
        spot_balances_with(&bench.vault, &node, &account)
            .0
            .expect("reads");
    }
    let traffic = String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned();
    let stderr = bench.sidecar.stderr_tail().join("\n");
    assert!(traffic.matches("\"sign_exchange_request\"").count() >= 16);
    for id in ExchangeId::ALL {
        for form in derivatives(&key(id, "ok").1) {
            assert!(
                !traffic.contains(&form),
                "{}: the traffic holds {form}",
                id.as_str()
            );
            assert!(
                !stderr.contains(&form),
                "{}: stderr holds {form}",
                id.as_str()
            );
        }
    }
    // OKX sends its passphrase in a header (ADR 0028, "A+"); KuCoin's travels only as its HMAC. Both use the
    // same fictional passphrase, so it may appear only inside OKX requests.
    let kucoin = traffic
        .split('\n')
        .filter(|line| line.contains("KC-API-"))
        .collect::<String>();
    assert!(!kucoin.is_empty());
    assert!(!kucoin.contains(PASSPHRASE));
}

#[test]
fn production_signs_nothing_for_the_stub() {
    let bench = bench_with(|_, _| SigningPolicy::production());
    let node = node(&bench, &bench.stub.origin);
    let (api_key, secret) = key(ExchangeId::Binance, "ok");
    let account = connect(&bench, ExchangeId::Binance, &api_key, &secret);
    let checked = check_key_with(&bench.vault, &node, &account).0;
    assert_eq!(checked, Err(ExchangeError::Refused));
}

#[test]
fn a_locked_vault_signs_nothing() {
    let bench = bench();
    let node = node(&bench, &bench.stub.origin);
    let (api_key, secret) = key(ExchangeId::Okx, "ok");
    let account = connect(&bench, ExchangeId::Okx, &api_key, &secret);
    let _ = bench.vault.call(|v| {
        v.lock();
        Ok(())
    });
    let asked = node.check_key(ExchangeId::Okx, &account);
    assert_eq!(asked, Err(ExchangeError::Locked));
    let unknown = node.check_key(ExchangeId::Okx, "00000000-0000-0000-0000-000000000000");
    assert_eq!(unknown, Err(ExchangeError::Locked));
}

/// E02 (ADR 0060): «Check key» on the real sidecar. A good key stays with the rights the exchange reported, a key
/// without read leaves no account behind, the same key again is refused, and the secret is not in the traffic.
#[test]
fn the_check_key_command_keeps_a_good_key_and_leaves_nothing_of_a_refused_one() {
    let bench = bench();
    let node = node(&bench, &bench.stub.origin);
    for id in ExchangeId::ALL {
        let (api_key, secret) = key(id, "ok");
        let connected = connect_checked_with(&bench.vault, &node, request(id, &api_key, &secret));
        assert_eq!(
            connected.0.map(|c| c.rights),
            Ok(expected(id).0),
            "{}",
            id.as_str()
        );
        let again = connect_checked_with(&bench.vault, &node, request(id, &api_key, &secret));
        assert_eq!(again.0.map(|c| c.rights), Err(ExchangeError::Duplicate));
        let (api_key, secret) = key(id, "np");
        let denied = connect_checked_with(&bench.vault, &node, request(id, &api_key, &secret));
        assert_eq!(denied.0.map(|c| c.rights), Err(ExchangeError::NoPermission));
    }
    let list = list_exchanges_with(&bench.vault).0.expect("lists");
    assert_eq!(list.rows.len(), ExchangeId::ALL.len());
    assert!(list.rows.iter().all(|row| row.accounts == 1), "{list:?}");
    let traffic = String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned();
    for id in ExchangeId::ALL {
        for form in ["ok", "np"]
            .iter()
            .flat_map(|tag| derivatives(&key(id, tag).1))
        {
            assert!(
                !traffic.contains(&form),
                "{}: the traffic holds {form}",
                id.as_str()
            );
        }
    }
}
