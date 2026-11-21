//! For the N01 tests (ADR 0036): a local EVM node (a JSON-RPC stub on a free port, no public network), a vault on
//! a real encrypted database and the real sidecar with its traffic tapped.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use obsyd_core::commands::{AppVault, NODE_CALL_TIMEOUT, SidecarNode, VaultHandle};
use obsyd_core::db::{Paths, SqliteStore};
use obsyd_core::sidecar::{NoHandler, Sidecar, SidecarError, Tap};
use obsyd_core::vault::{KdfParams, KdfPolicy, PasswordInput, SystemClock, Vault};
use serde_json::{Value, json};

use super::Scratch;
use super::node::dev_sidecar;

pub const PASSWORD: &str = "fictional-pass-1234";
pub const CHAIN_ID: u64 = 31_337;
pub const BALANCE_WEI: &str = "1234500000000000000";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

/// The node: answers `eth_chainId` and `eth_getBalance`, alone or in a JSON-RPC batch (the sidecar batches the
/// native balances where Multicall3 is missing, as here), keeps every request body it was sent. Once silenced
/// it closes every connection without a word, as a node behind a dropped network.
pub struct LocalNode {
    pub url: String,
    pub seen: Arc<Mutex<Vec<String>>>,
    silent: Arc<AtomicBool>,
}

fn read_request(stream: &TcpStream) -> Option<String> {
    let mut reader = BufReader::new(stream);
    let mut length = 0usize;
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).ok()?;
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':')
            && name.eq_ignore_ascii_case("content-length")
        {
            length = value.trim().parse().ok()?;
        }
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    String::from_utf8(body).ok()
}

fn answer(body: &str, chain_id: u64) -> Value {
    match serde_json::from_str(body).unwrap_or(Value::Null) {
        Value::Array(batch) => Value::Array(
            batch
                .iter()
                .map(|request| answer_one(request, chain_id))
                .collect(),
        ),
        request => answer_one(&request, chain_id),
    }
}

fn answer_one(request: &Value, chain_id: u64) -> Value {
    let result = match request["method"].as_str() {
        Some("eth_chainId") => json!(format!("0x{chain_id:x}")),
        Some("eth_getBalance") => {
            let wei: u128 = BALANCE_WEI.parse().expect("digits");
            json!(format!("0x{wei:x}"))
        }
        _ => {
            return json!({ "jsonrpc": "2.0", "id": request["id"], "error": { "code": -32601, "message": "no" } });
        }
    };
    json!({ "jsonrpc": "2.0", "id": request["id"], "result": result })
}

fn serve(stream: &mut TcpStream, seen: &Mutex<Vec<String>>, chain_id: u64) {
    let Some(body) = read_request(stream) else {
        return;
    };
    let reply = answer(&body, chain_id).to_string();
    seen.lock()
        .unwrap_or_else(PoisonError::into_inner)
        .push(body);
    let head = format!(
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

impl LocalNode {
    pub fn start() -> Self {
        Self::of_chain(CHAIN_ID)
    }

    /// A node of another chain (D02: two networks, one of them falls silent).
    pub fn of_chain(chain_id: u64) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("binds a free port");
        let url = format!("http://{}", listener.local_addr().expect("address"));
        let seen = Arc::new(Mutex::new(Vec::new()));
        let silent = Arc::new(AtomicBool::new(false));
        let log = Arc::clone(&seen);
        let quiet = Arc::clone(&silent);
        thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                if !quiet.load(Ordering::SeqCst) {
                    serve(&mut stream, &log, chain_id);
                }
            }
        });
        Self { url, seen, silent }
    }

    /// From now on no request gets an answer.
    pub fn silence(&self) {
        self.silent.store(true, Ordering::SeqCst);
    }

    pub fn requests(&self) -> Vec<String> {
        self.seen
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

/// An address where nothing listens: a port that was free a moment ago.
pub fn dead_url() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").expect("binds");
    let url = format!("http://{}", listener.local_addr().expect("address"));
    drop(listener);
    url
}

/// An unlocked vault on an encrypted database in `scratch`.
pub fn opened_vault(scratch: &Scratch) -> VaultHandle {
    let store = SqliteStore::new(Paths::in_dir(&scratch.file("")));
    let vault: AppVault = Vault::new(store, SystemClock, KdfPolicy::new(CHEAP, CHEAP));
    let handle = VaultHandle::new(vault);
    handle
        .call(|v| v.create(&PasswordInput::new(PASSWORD.to_owned())))
        .0
        .expect("creates");
    handle
}

/// The real sidecar from source; every byte of its protocol traffic lands in the returned tap.
pub fn tapped_sidecar() -> (Sidecar, Tap) {
    let tap: Tap = Arc::new(Mutex::new(Vec::new()));
    let sidecar = Sidecar::start_tapped(dev_sidecar(), Arc::new(NoHandler), Some(Arc::clone(&tap)))
        .expect("the sidecar starts");
    (sidecar, tap)
}

/// The sidecar as the node of the network commands.
pub fn node_of(
    sidecar: &Sidecar,
) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError> + '_> {
    SidecarNode(move |method: &str, params| sidecar.call(method, params, NODE_CALL_TIMEOUT))
}

/// `evm.address` of the real sidecar for a public key in `0x04…` form.
pub fn sidecar_address(sidecar: &Sidecar, public_key: &str) -> String {
    let reply = sidecar
        .call(
            "evm.address",
            json!({ "publicKey": public_key }),
            Duration::from_secs(30),
        )
        .expect("the sidecar answers");
    reply["address"].as_str().expect("an address").to_owned()
}
