//! For the N07 tests (ADR 0058): a local server that is the Sui GraphQL service and the price source of SUI and
//! answers only with the recorded files of `packages/sidecar/test/fixtures` (`sui-data/answers.json`, `prices`). No
//! public network.

use std::fs;
use std::io::Write;
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{Value, json};

use super::evm_data::read_request;

fn recorded(dir: &str, name: &str) -> String {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../packages/sidecar/test/fixtures")
        .join(dir);
    fs::read_to_string(dir.join(name)).expect("the recorded file is there")
}

/// The recorded GraphQL answers.
pub fn answers() -> Value {
    serde_json::from_str(&recorded("sui-data", "answers.json")).expect("json")
}

/// The long form of a coin type: the package address in 64 hex digits, as the service writes it.
fn long(coin_type: &str) -> String {
    let (package, rest) = coin_type.split_once("::").unwrap_or((coin_type, ""));
    let digits = package.trim_start_matches("0x");
    format!("0x{digits:0>64}::{rest}")
}

/// Every coin of each wallet asked under an alias `w<n>` with the variable `a<n>` (N09).
fn balances(variables: &Value, all: &Value) -> Value {
    let mut data = serde_json::Map::new();
    let empty = serde_json::Map::new();
    let recorded = all["balances"].as_object().unwrap_or(&empty);
    for (name, wallet) in variables.as_object().unwrap_or(&empty) {
        let prefix = format!("{}|", wallet.as_str().unwrap_or(""));
        let nodes: Vec<Value> = recorded
            .iter()
            .filter_map(|(key, amount)| {
                let coin = key.strip_prefix(&prefix)?;
                Some(json!({ "coinType": { "repr": long(coin) }, "totalBalance": amount }))
            })
            .collect();
        data.insert(
            format!("w{}", &name[1..]),
            json!({ "balances": { "nodes": nodes } }),
        );
    }
    json!({ "data": data })
}

/// What each coin type asked under `t<n>` is, as alias `c<n>` (N09).
fn metadata(variables: &Value, all: &Value) -> Value {
    let mut data = serde_json::Map::new();
    let empty = serde_json::Map::new();
    for (name, coin) in variables.as_object().unwrap_or(&empty) {
        let meta = all["coinMetadata"][coin.as_str().unwrap_or("")].clone();
        data.insert(format!("c{}", &name[1..]), meta);
    }
    json!({ "data": data })
}

fn graphql(body: &str) -> Option<Value> {
    let request: Value = serde_json::from_str(body).ok()?;
    let query = request["query"].as_str()?;
    let variables = &request["variables"];
    let all = answers();
    let reply = if query.contains("chainIdentifier") {
        json!({ "data": { "chainIdentifier": all["chainIdentifier"] } })
    } else if query.contains("balances(") {
        balances(variables, &all)
    } else if query.contains("coinMetadata") {
        metadata(variables, &all)
    } else if query.contains("transactions") {
        let address = variables["address"].as_str()?;
        let cursor = variables["cursor"].as_str().unwrap_or("");
        all["pages"][format!("{address}|{cursor}")].clone()
    } else {
        return None;
    };
    (!reply.is_null()).then_some(reply)
}

fn answer(first: &str, body: &str) -> (u16, String) {
    let target = first.split_whitespace().nth(1).unwrap_or("");
    if target.starts_with("/prices/current/") {
        return (200, recorded("prices", "current-sui.json"));
    }
    if target.starts_with("/percentage/") {
        return (200, recorded("prices", "percentage.json"));
    }
    graphql(body).map_or((404, "not recorded".to_owned()), |reply| {
        (200, reply.to_string())
    })
}

fn serve(stream: &mut TcpStream, seen: &Mutex<Vec<String>>) {
    let Some((first, body)) = read_request(stream) else {
        return;
    };
    seen.lock()
        .expect("lock")
        .push(format!("{} {body}", first.trim_end()));
    let (status, reply) = answer(&first, &body);
    let head = format!(
        "HTTP/1.1 {status} OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

pub struct SuiServer {
    /// The GraphQL service and the price source: `http://127.0.0.1:<port>`.
    pub root: String,
    silent: Arc<AtomicBool>,
    seen: Arc<Mutex<Vec<String>>>,
}

impl SuiServer {
    pub fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("binds a free port");
        let root = format!("http://{}", listener.local_addr().expect("address"));
        let silent = Arc::new(AtomicBool::new(false));
        let seen = Arc::new(Mutex::new(Vec::new()));
        let (quiet, log) = (Arc::clone(&silent), Arc::clone(&seen));
        thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                if !quiet.load(Ordering::SeqCst) {
                    serve(&mut stream, &log);
                }
            }
        });
        Self { root, silent, seen }
    }

    /// From now on no request gets an answer: the network dropped.
    pub fn silence(&self) {
        self.silent.store(true, Ordering::SeqCst);
    }

    /// Every request line and body so far.
    pub fn seen(&self) -> Vec<String> {
        self.seen.lock().expect("lock").clone()
    }
}
