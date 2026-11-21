//! For the N03 tests (ADR 0054): a local server that is the Esplora API and the price source of Bitcoin and answers
//! only with the recorded files of `packages/sidecar/test/fixtures` (`btc-data`, `prices`). No public network.

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::Value;

/// The wallet of the recorded answers: the P2WPKH of key 1 (the BIP-173 example), nobody's wallet.
pub const WALLET: &str = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
/// Key 1 as a compressed mainnet WIF (the public vector of the Bitcoin wiki form).
pub const KEY_ONE_WIF: &str = "KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn";

fn recorded(dir: &str, name: &str) -> String {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../packages/sidecar/test/fixtures")
        .join(dir);
    fs::read_to_string(dir.join(name)).expect("the recorded file is there")
}

fn next_after() -> String {
    let readme: Value = serde_json::from_str(&recorded("btc-data", "README.json")).expect("json");
    readme["nextAfter"].as_str().expect("a txid").to_owned()
}

fn answer(path: &str) -> (u16, String) {
    let address = format!("/api/address/{WALLET}");
    let chain = format!("{address}/txs/chain/{}", next_after());
    let file = match path {
        "/api/blocks/tip/height" => return (200, "976940".to_owned()),
        p if p == address => ("btc-data", "esplora-address.json"),
        p if p == format!("{address}/txs") => ("btc-data", "esplora-txs-1.json"),
        p if p == chain => ("btc-data", "esplora-txs-chain-2.json"),
        p if p.starts_with("/prices/current/") => ("prices", "current-bitcoin.json"),
        p if p.starts_with("/percentage/") => ("prices", "percentage.json"),
        _ => return (404, "not recorded".to_owned()),
    };
    (200, recorded(file.0, file.1))
}

fn serve(stream: &mut TcpStream, seen: &Mutex<Vec<String>>) {
    let mut first = String::new();
    if BufReader::new(&*stream).read_line(&mut first).is_err() {
        return;
    }
    let path = first.split_whitespace().nth(1).unwrap_or("").to_owned();
    seen.lock().expect("lock").push(path.clone());
    let (status, reply) = answer(&path);
    let head = format!(
        "HTTP/1.1 {status} OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

pub struct EsploraServer {
    /// The base the sidecar asks: `http://127.0.0.1:<port>/api`.
    pub api: String,
    /// Where the price source answers.
    pub root: String,
    silent: Arc<AtomicBool>,
    seen: Arc<Mutex<Vec<String>>>,
}

impl EsploraServer {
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
            api: format!("{root}/api"),
            root,
            silent,
            seen,
        }
    }

    /// From now on no request gets an answer: the network dropped.
    pub fn silence(&self) {
        self.silent.store(true, Ordering::SeqCst);
    }

    /// Every path asked so far.
    pub fn seen(&self) -> Vec<String> {
        self.seen.lock().expect("lock").clone()
    }
}
