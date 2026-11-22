//! For the N05 tests (ADR 0056): a local server that is toncenter API v3 and the price source of TON and answers only
//! with the recorded files of `packages/sidecar/test/fixtures` (`ton-data/answers.json`, `prices`). No public
//! network.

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

/// The recorded toncenter answers.
pub fn answers() -> Value {
    serde_json::from_str(&recorded("ton-data", "answers.json")).expect("json")
}

fn answer(target: &str) -> (u16, String) {
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let all = answers();
    let cursor = query
        .split('&')
        .find_map(|pair| pair.strip_prefix("cursor="))
        .unwrap_or("first");
    let reply = match path {
        "/api/v3/masterchainInfo" => all["masterchainInfo"].clone(),
        "/api/v3/accountStates" => all["accountStates"].clone(),
        "/api/v3/jetton/wallets" => all["jettonWallets"].clone(),
        "/api/v3/actions" => all["actions"][cursor].clone(),
        p if p.starts_with("/prices/current/") => {
            return (200, recorded("prices", "current-ton.json"));
        }
        p if p.starts_with("/percentage/") => return (200, recorded("prices", "percentage.json")),
        _ => return (404, "not recorded".to_owned()),
    };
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

pub struct TonServer {
    /// The base the sidecar asks: `http://127.0.0.1:<port>/api/v3`.
    pub api: String,
    /// Where the price source answers.
    pub root: String,
    silent: Arc<AtomicBool>,
    seen: Arc<Mutex<Vec<String>>>,
}

impl TonServer {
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
            api: format!("{root}/api/v3"),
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
