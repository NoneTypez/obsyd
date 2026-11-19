//! For the N02 tests (ADR 0038): one local server that is both the node and the explorer of Ethereum and answers
//! only with the recorded files of `packages/sidecar/test/fixtures/evm-data`. No public network.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use serde_json::{Value, json};

pub const WALLET: &str = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const EMPTY_PAGE: &str = r#"{"items":[],"next_page_params":null}"#;

pub fn fixture(name: &str) -> String {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../packages/sidecar/test/fixtures/evm-data");
    fs::read_to_string(dir.join(name)).expect("the recorded file is there")
}

pub struct RecordedServer {
    pub url: String,
    silent: Arc<AtomicBool>,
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

fn rpc(body: &str, multicall: &Value) -> String {
    let request: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let result = match request["method"].as_str() {
        Some("eth_chainId") => json!("0x1"),
        Some("eth_call") if request["params"][0]["data"] == multicall["request"]["data"] => {
            multicall["result"].clone()
        }
        _ => return json!({ "jsonrpc": "2.0", "id": request["id"], "error": { "code": -32000, "message": "not recorded" } }).to_string(),
    };
    json!({ "jsonrpc": "2.0", "id": request["id"], "result": result }).to_string()
}

fn explorer(path: &str) -> String {
    if !path.contains(WALLET) {
        return EMPTY_PAGE.to_owned();
    }
    if path.contains("/token-transfers") {
        fixture("blockscout-token-transfers-1.json")
    } else if path.contains("block_number=108") {
        fixture("blockscout-transactions-2.json")
    } else {
        fixture("blockscout-transactions-1.json")
    }
}

fn serve(stream: &mut TcpStream, multicall: &Value) {
    let Some((first, body)) = read_request(stream) else {
        return;
    };
    let reply = match first.split_whitespace().nth(1) {
        Some(path) if first.starts_with("GET") => explorer(path),
        _ => rpc(&body, multicall),
    };
    let head = format!(
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

impl RecordedServer {
    pub fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("binds a free port");
        let url = format!("http://{}", listener.local_addr().expect("address"));
        let multicall: Value = serde_json::from_str(&fixture("multicall.json")).expect("json");
        let silent = Arc::new(AtomicBool::new(false));
        let quiet = Arc::clone(&silent);
        thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                if !quiet.load(Ordering::SeqCst) {
                    serve(&mut stream, &multicall);
                }
            }
        });
        Self { url, silent }
    }

    /// From now on no request gets an answer: the network dropped.
    pub fn silence(&self) {
        self.silent.store(true, Ordering::SeqCst);
    }
}
