//! For the N04 tests (ADR 0055): a local server that is the Solana JSON-RPC node and the price source and answers
//! only with the recorded files of `packages/sidecar/test/fixtures` (`sol-data/answers.json`, `prices`). Batches
//! are answered call by call; a question that was not recorded gets a `null` result. No public network.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{Value, json};

fn recorded(dir: &str, name: &str) -> String {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../packages/sidecar/test/fixtures")
        .join(dir);
    fs::read_to_string(dir.join(name)).expect("the recorded file is there")
}

const TOKEN_2022: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

/// The recorded answers of the node (the file's own description of the wallet, its token account and the mints).
pub fn answers() -> Value {
    serde_json::from_str(&recorded("sol-data", "answers.json")).expect("json")
}

fn result(answers: &Value, method: &str, params: &Value) -> Value {
    let first = params[0].as_str().unwrap_or("");
    match method {
        "getGenesisHash" => answers["genesis"].clone(),
        "getMultipleAccounts" => {
            let recorded = &answers["getMultipleAccounts"];
            let asked = params[0].as_array().cloned().unwrap_or_default();
            let value: Vec<Value> = asked
                .iter()
                .map(|address| recorded["value"][address.as_str().unwrap_or("")].clone())
                .collect();
            json!({ "context": recorded["context"], "value": value })
        }
        // The Token-2022 program has its own recorded accounts (N09).
        "getTokenAccountsByOwner" if params[1]["programId"] == TOKEN_2022 => {
            answers["getTokenAccountsByOwner2022"][first].clone()
        }
        "getTokenAccountsByOwner" => answers["getTokenAccountsByOwner"][first].clone(),
        "getSignaturesForAddress" => {
            let before = params[1]["before"].as_str().unwrap_or("first");
            let page = &answers["getSignaturesForAddress"][first][before];
            if page.is_null() {
                json!([])
            } else {
                page.clone()
            }
        }
        "getTransaction" => answers["getTransaction"][first].clone(),
        _ => Value::Null,
    }
}

fn rpc(body: &str, answers: &Value) -> String {
    let batch: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let replies: Vec<Value> = batch
        .as_array()
        .map(|calls| {
            calls
                .iter()
                .map(|call| {
                    let method = call["method"].as_str().unwrap_or("");
                    let result = result(answers, method, &call["params"]);
                    json!({ "jsonrpc": "2.0", "id": call["id"], "result": result })
                })
                .collect()
        })
        .unwrap_or_default();
    Value::Array(replies).to_string()
}

/// The request line and the body.
fn read_request(stream: &TcpStream) -> Option<(String, String)> {
    let mut reader = BufReader::new(stream);
    let mut first = String::new();
    reader.read_line(&mut first).ok()?;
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
    Some((first, String::from_utf8(body).ok()?))
}

fn answer(first: &str, body: &str, answers: &Value) -> (u16, String) {
    let path = first.split_whitespace().nth(1).unwrap_or("");
    if first.starts_with("POST") {
        return (200, rpc(body, answers));
    }
    let file = if path.starts_with("/prices/current/") {
        "current-solana.json"
    } else if path.starts_with("/percentage/") {
        "percentage.json"
    } else {
        return (404, "not recorded".to_owned());
    };
    (200, recorded("prices", file))
}

fn serve(stream: &mut TcpStream, seen: &Mutex<Vec<String>>, answers: &Value) {
    let Some((first, body)) = read_request(stream) else {
        return;
    };
    seen.lock().expect("lock").push(format!("{first}{body}"));
    let (status, reply) = answer(&first, &body, answers);
    let head = format!(
        "HTTP/1.1 {status} OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

pub struct SolanaServer {
    /// The node and the price source: `http://127.0.0.1:<port>`.
    pub root: String,
    silent: Arc<AtomicBool>,
    seen: Arc<Mutex<Vec<String>>>,
}

impl SolanaServer {
    pub fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("binds a free port");
        let root = format!("http://{}", listener.local_addr().expect("address"));
        let silent = Arc::new(AtomicBool::new(false));
        let seen = Arc::new(Mutex::new(Vec::new()));
        let (quiet, log) = (Arc::clone(&silent), Arc::clone(&seen));
        let recorded = answers();
        thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                if !quiet.load(Ordering::SeqCst) {
                    serve(&mut stream, &log, &recorded);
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
