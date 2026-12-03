//! For the N02, D01 and N08 tests (ADR 0038–0040): a local server that is the node, the explorer and the price
//! source of one network and answers only with the recorded files of `packages/sidecar/test/fixtures` (`evm-data`,
//! `prices`). No public network.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use obsyd_core::commands::{PRICE_API, SidecarNode, VaultHandle, import_evm_lines_with};
use obsyd_core::sidecar::{Sidecar, SidecarError};
use serde_json::{Value, json};

use super::evm::node_of;

pub const WALLET: &str = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const EMPTY_PAGE: &str = r#"{"items":[],"next_page_params":null}"#;

pub fn fixture(name: &str) -> String {
    recorded("evm-data", name)
}

fn recorded(dir: &str, name: &str) -> String {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../packages/sidecar/test/fixtures")
        .join(dir);
    fs::read_to_string(dir.join(name)).expect("the recorded file is there")
}

pub struct RecordedServer {
    pub url: String,
    silent: Arc<AtomicBool>,
    prices_down: Arc<AtomicBool>,
}

/// What one server answers: the chain id it reports, its recorded Multicall3 call and the price file.
struct Recorded {
    chain_id: u64,
    multicall: Value,
    /// Ethereum's recorded calls about the token outside the list (N09, `found.json`).
    found: Vec<Value>,
    prices: &'static str,
}

fn found_calls(chain_id: u64) -> Vec<Value> {
    if chain_id != 1 {
        return Vec::new();
    }
    let found: Value = serde_json::from_str(&fixture("found.json")).expect("json");
    found["calls"].as_array().cloned().unwrap_or_default()
}

/// The first two public key vectors of ethereum/tests imported as wallets (the wallets of the recorded answers).
/// Returns their keys, to check that none leaves the core.
pub fn import_vector_wallets(vault: &VaultHandle) -> Vec<String> {
    let vectors: Value = serde_json::from_str(include_str!("../../src/signer/evm/vectors.json"))
        .expect("vectors parse");
    let lines: Vec<String> = vectors["keyaddr"].as_array().expect("pairs")[..2]
        .iter()
        .map(|pair| format!("0x{}", pair["key"].as_str().expect("key")))
        .collect();
    let lines: Vec<&str> = lines.iter().map(String::as_str).collect();
    let report = vault
        .call(|v| Ok(import_evm_lines_with(v, &lines)))
        .0
        .expect("runs")
        .expect("imports");
    assert_eq!(report.accepted.len(), 2);
    lines.iter().map(|line| line[2..].to_owned()).collect()
}

/// The real sidecar, with the price source moved from DefiLlama to the local server.
pub fn redirected<'a>(
    sidecar: &'a Sidecar,
    url: &'a str,
) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError> + 'a> {
    let node = node_of(sidecar);
    SidecarNode(move |method: &str, mut params: Value| {
        if method == "prices.current" {
            assert_eq!(params["apiUrl"], PRICE_API);
            params["apiUrl"] = json!(url);
        }
        (node.0)(method, params)
    })
}

/// The request line and the body.
pub fn read_request(stream: &TcpStream) -> Option<(String, String)> {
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

fn rpc(body: &str, recorded: &Recorded) -> String {
    let request: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let multicall = &recorded.multicall;
    let result = match request["method"].as_str() {
        Some("eth_chainId") => json!(format!("{:#x}", recorded.chain_id)),
        Some("eth_call") if request["params"][0]["data"] == multicall["request"]["data"] => {
            multicall["result"].clone()
        }
        Some("eth_call") => {
            let data = &request["params"][0]["data"];
            match recorded.found.iter().find(|c| &c["request"]["data"] == data) {
                Some(call) => call["result"].clone(),
                None => return json!({ "jsonrpc": "2.0", "id": request["id"], "error": { "code": -32000, "message": "not recorded" } }).to_string(),
            }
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

/// The DefiLlama coins API: `/prices/current/<coins>` and `/percentage/<coins>?period=24h`.
fn price_source(path: &str, current: &str, down: bool) -> Option<(u16, String)> {
    let file = if path.starts_with("/prices/current/") {
        current
    } else if path.starts_with("/percentage/") {
        "percentage.json"
    } else {
        return None;
    };
    Some(if down {
        (503, "{}".to_owned())
    } else {
        (200, recorded("prices", file))
    })
}

fn serve(stream: &mut TcpStream, recorded: &Recorded, prices_down: bool) {
    let Some((first, body)) = read_request(stream) else {
        return;
    };
    let (status, reply) = match first.split_whitespace().nth(1) {
        Some(path) if first.starts_with("GET") => price_source(path, recorded.prices, prices_down)
            .unwrap_or_else(|| (200, explorer(path))),
        _ => (200, rpc(&body, recorded)),
    };
    let head = format!(
        "HTTP/1.1 {status} OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

impl RecordedServer {
    /// Ethereum with the recorded prices of D01.
    pub fn start() -> Self {
        let multicall: Value = serde_json::from_str(&fixture("multicall.json")).expect("json");
        Self::serving(Recorded {
            chain_id: 1,
            multicall,
            found: found_calls(1),
            prices: "current.json",
        })
    }

    /// A default network of N08 (`evm:<chain id>`) that reports `reported` as its chain id, with the recorded
    /// prices of every network.
    pub fn network(chain_id: u64, reported: u64) -> Self {
        let multicall: Value = if chain_id == 1 {
            serde_json::from_str(&fixture("multicall.json")).expect("json")
        } else {
            let all: Value =
                serde_json::from_str(&fixture("multicall-networks.json")).expect("json");
            all[format!("evm:{chain_id}")].clone()
        };
        assert!(multicall["request"].is_object(), "recorded for {chain_id}");
        Self::serving(Recorded {
            chain_id: reported,
            multicall,
            found: found_calls(chain_id),
            prices: "current-networks.json",
        })
    }

    fn serving(recorded: Recorded) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("binds a free port");
        let url = format!("http://{}", listener.local_addr().expect("address"));
        let silent = Arc::new(AtomicBool::new(false));
        let prices_down = Arc::new(AtomicBool::new(false));
        let (quiet, no_prices) = (Arc::clone(&silent), Arc::clone(&prices_down));
        thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                if !quiet.load(Ordering::SeqCst) {
                    serve(&mut stream, &recorded, no_prices.load(Ordering::SeqCst));
                }
            }
        });
        Self {
            url,
            silent,
            prices_down,
        }
    }

    /// From now on the price source answers 503; the node and the explorer still answer.
    pub fn fail_prices(&self) {
        self.prices_down.store(true, Ordering::SeqCst);
    }

    /// From now on no request gets an answer: the network dropped.
    pub fn silence(&self) {
        self.silent.store(true, Ordering::SeqCst);
    }
}
