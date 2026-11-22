//! For the N06 tests (ADR 0057): a local server that is a Cosmos SDK REST node and the price source of ATOM and
//! answers only with the recorded files of `packages/sidecar/test/fixtures` (`cosmos-data/answers.json`, `prices`).
//! No public network.

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::Value;

fn recorded(dir: &str, name: &str) -> String {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../packages/sidecar/test/fixtures")
        .join(dir);
    fs::read_to_string(dir.join(name)).expect("the recorded file is there")
}

/// The recorded REST answers.
pub fn answers() -> Value {
    serde_json::from_str(&recorded("cosmos-data", "answers.json")).expect("json")
}

const BALANCES: &str = "/cosmos/bank/v1beta1/balances/";

/// The feed and page of a `txs` question: `spent:1`, `received:2`.
fn feed_of(query: &str) -> String {
    let feed = if query.contains("coin_spent") {
        "spent"
    } else {
        "received"
    };
    let page = query
        .split('&')
        .find_map(|pair| pair.strip_prefix("page="))
        .unwrap_or("1");
    format!("{feed}:{page}")
}

fn answer(target: &str) -> (u16, String) {
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let all = answers();
    let reply = match path {
        "/cosmos/base/tendermint/v1beta1/node_info" => all["nodeInfo"].clone(),
        "/cosmos/tx/v1beta1/txs" => all["txs"][feed_of(query)].clone(),
        p if p.starts_with(BALANCES) => {
            let address = p[BALANCES.len()..].trim_end_matches("/by_denom");
            all["balances"][address].clone()
        }
        p if p.starts_with("/prices/current/") => {
            return (200, recorded("prices", "current-cosmos.json"));
        }
        p if p.starts_with("/percentage/") => return (200, recorded("prices", "percentage.json")),
        _ => return (404, "not recorded".to_owned()),
    };
    if reply.is_null() {
        return (404, "not recorded".to_owned());
    }
    (200, reply.to_string())
}

fn serve(stream: &mut TcpStream, seen: &Mutex<Vec<String>>) {
    let mut first = String::new();
    if BufReader::new(&*stream).read_line(&mut first).is_err() {
        return;
    }
    let target = first.split_whitespace().nth(1).unwrap_or("").to_owned();
    seen.lock().expect("lock").push(target.clone());
    let (status, reply) = answer(&target);
    let head = format!(
        "HTTP/1.1 {status} OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

pub struct CosmosServer {
    /// The node and the price source: `http://127.0.0.1:<port>`.
    pub root: String,
    silent: Arc<AtomicBool>,
    seen: Arc<Mutex<Vec<String>>>,
}

impl CosmosServer {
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
        Self {
            root,
            silent,
            seen,
        }
    }

    /// From now on no request gets an answer: the network dropped.
    pub fn silence(&self) {
        self.silent.store(true, Ordering::SeqCst);
    }

    /// Every request target asked so far.
    pub fn seen(&self) -> Vec<String> {
        self.seen.lock().expect("lock").clone()
    }
}
