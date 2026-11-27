//! A local EVM chain for the W07 tests (ADR 0052): a JSON-RPC server on a free port that keeps balances, token
//! balances and nonces, and on `eth_sendRawTransaction` reads the EIP-1559 bytes itself, recovers the sender from the
//! signature (k256, here in the test only), checks the chain, the nonce and the funds, and moves the value. No public
//! network, no real funds; addresses and keys are fictional.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;

use k256::ecdsa::{RecoveryId, Signature, VerifyingKey};
use k256::elliptic_curve::sec1::ToSec1Point;
use serde_json::{Value, json};
use sha3::{Digest, Keccak256};

use super::rlp::{Item, bytes_of, decode, encode, number};

pub const GWEI: u128 = 1_000_000_000;
const BASE_FEE: u128 = GWEI;
const TIP: u128 = GWEI;
const NATIVE_GAS: u128 = 21_000;
const TOKEN_GAS: u128 = 60_000;

/// A transaction the chain took: its sender as recovered from the signature and its hash.
#[derive(Debug, Clone)]
pub struct Taken {
    pub from: String,
    pub hash: String,
    pub raw: String,
    /// What it paid (W07b): the gas it used and the price of one, `min(maxFee, base + tip)`.
    pub gas_used: u128,
    pub gas_price: u128,
}

/// How the chain answers `eth_sendRawTransaction` (W07b).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Sending {
    #[default]
    Answer,
    /// Takes the transaction and closes the connection without an answer.
    TakeSilently,
    /// Keeps the transaction aside without a receipt (a mempool) and closes without an answer; `mine` takes it.
    HoldSilently,
}

#[derive(Default)]
pub struct ChainState {
    pub balances: HashMap<String, u128>,
    /// (contract, owner) → amount.
    pub tokens: HashMap<(String, String), u128>,
    pub nonces: HashMap<String, u64>,
    pub taken: Vec<Taken>,
    /// Every request body, in order.
    pub requests: Vec<String>,
    pub sending: Sending,
    /// Transactions held aside (`Sending::HoldSilently`).
    pub held: Vec<String>,
    /// Contracts that take any call (PL02): the call costs gas and moves no token.
    pub contracts: Vec<String>,
}

pub struct LocalChain {
    pub url: String,
    pub chain_id: u64,
    pub state: Arc<Mutex<ChainState>>,
}

impl LocalChain {
    pub fn start(chain_id: u64) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("binds a free port");
        let url = format!("http://{}", listener.local_addr().expect("address"));
        let state = Arc::new(Mutex::new(ChainState::default()));
        let shared = Arc::clone(&state);
        thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                serve(&mut stream, &shared, chain_id);
            }
        });
        Self {
            url,
            chain_id,
            state,
        }
    }

    pub fn with<T>(&self, read: impl FnOnce(&mut ChainState) -> T) -> T {
        read(&mut self.state.lock().unwrap_or_else(PoisonError::into_inner))
    }

    pub fn fund(&self, address: &str, wei: u128) {
        self.with(|state| state.balances.insert(address.to_ascii_lowercase(), wei));
    }

    pub fn fund_token(&self, contract: &str, owner: &str, amount: u128) {
        let key = (contract.to_ascii_lowercase(), owner.to_ascii_lowercase());
        self.with(|state| state.tokens.insert(key, amount));
    }

    pub fn balance(&self, address: &str) -> u128 {
        self.with(|state| {
            state
                .balances
                .get(&address.to_ascii_lowercase())
                .copied()
                .unwrap_or(0)
        })
    }

    pub fn token_balance(&self, contract: &str, owner: &str) -> u128 {
        let key = (contract.to_ascii_lowercase(), owner.to_ascii_lowercase());
        self.with(|state| state.tokens.get(&key).copied().unwrap_or(0))
    }

    /// A contract that takes any call (lower-case address).
    pub fn allow_calls(&self, contract: &str) {
        self.with(|state| state.contracts.push(contract.to_lowercase()));
    }

    pub fn set_sending(&self, sending: Sending) {
        self.with(|state| state.sending = sending);
    }

    /// Takes every held transaction, as a block would.
    pub fn mine(&self, chain_id: u64) {
        self.with(|state| {
            for raw in std::mem::take(&mut state.held) {
                take(state, &raw, chain_id).expect("a held transaction is valid");
            }
        });
    }

    /// Another transaction of `address` took the next nonce.
    pub fn bump_nonce(&self, address: &str) {
        self.with(|state| {
            *state
                .nonces
                .entry(address.to_ascii_lowercase())
                .or_insert(0) += 1
        });
    }

    pub fn taken(&self) -> Vec<Taken> {
        self.with(|state| state.taken.clone())
    }

    pub fn methods(&self) -> Vec<String> {
        self.with(|state| {
            state
                .requests
                .iter()
                .filter_map(|body| serde_json::from_str::<Value>(body).ok())
                .filter_map(|request| request["method"].as_str().map(str::to_owned))
                .collect()
        })
    }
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

fn serve(stream: &mut TcpStream, state: &Mutex<ChainState>, chain_id: u64) {
    let Some(body) = read_request(stream) else {
        return;
    };
    let request: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
    let reply = {
        let mut state = state.lock().unwrap_or_else(PoisonError::into_inner);
        state.requests.push(body);
        let sending = request["method"] == "eth_sendRawTransaction";
        if sending && state.sending != Sending::Answer {
            let raw = param(&request, 0);
            if state.sending == Sending::TakeSilently {
                take(&mut state, &raw, chain_id).ok();
            } else {
                state.held.push(raw);
            }
            // The connection closes without an answer.
            return;
        }
        let outcome = answer(&mut state, &request, chain_id);
        match outcome {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": request["id"], "result": result }),
            Err(message) => {
                json!({ "jsonrpc": "2.0", "id": request["id"], "error": { "code": -32000, "message": message } })
            }
        }
    }
    .to_string();
    let head = format!(
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(reply.as_bytes());
}

fn hex(value: u128) -> Value {
    json!(format!("0x{value:x}"))
}

fn param(request: &Value, at: usize) -> String {
    request["params"][at]
        .as_str()
        .unwrap_or_default()
        .to_ascii_lowercase()
}

fn answer(state: &mut ChainState, request: &Value, chain_id: u64) -> Result<Value, String> {
    match request["method"].as_str().unwrap_or_default() {
        "eth_chainId" => Ok(hex(u128::from(chain_id))),
        "eth_getBalance" => Ok(hex(state
            .balances
            .get(&param(request, 0))
            .copied()
            .unwrap_or(0))),
        "eth_getTransactionCount" => {
            let nonce = state.nonces.get(&param(request, 0)).copied().unwrap_or(0);
            Ok(hex(u128::from(nonce)))
        }
        "eth_getBlockByNumber" => Ok(json!({
            "number": "0x10", "hash": format!("0x{}", "ab".repeat(32)),
            "parentHash": format!("0x{}", "cd".repeat(32)), "baseFeePerGas": hex(BASE_FEE),
            "gasLimit": "0x1c9c380", "gasUsed": "0x0", "timestamp": "0x6553f100", "transactions": [],
        })),
        "eth_maxPriorityFeePerGas" => Ok(hex(TIP)),
        "eth_estimateGas" => {
            let data = request["params"][0]["data"].as_str().unwrap_or("0x");
            Ok(hex(if data.len() > 2 {
                TOKEN_GAS
            } else {
                NATIVE_GAS
            }))
        }
        "eth_getTransactionReceipt" => {
            let hash = param(request, 0);
            match state.taken.iter().find(|taken| taken.hash == hash) {
                Some(taken) => Ok(json!({
                    "transactionHash": hash, "status": "0x1", "blockNumber": "0x11",
                    "gasUsed": hex(taken.gas_used), "effectiveGasPrice": hex(taken.gas_price),
                })),
                None => Ok(Value::Null),
            }
        }
        "eth_sendRawTransaction" => {
            take(state, &param(request, 0), chain_id).map(|hash| json!(hash))
        }
        other => Err(format!("unknown method {other}")),
    }
}

// --- the transaction: the sender and the effect ---

fn keccak(bytes: &[u8]) -> [u8; 32] {
    Keccak256::digest(bytes).into()
}

fn address_of(bytes: &[u8]) -> String {
    let digits: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    format!("0x{digits}")
}

/// The sender of a type-2 transaction, from its signature over `0x02 ‖ rlp(first nine fields)`.
fn sender(fields: &[Item]) -> Result<String, String> {
    let mut payload = vec![0x02];
    let unsigned: Vec<Item> = fields[..9]
        .iter()
        .map(|item| match item {
            Item::Bytes(bytes) => Item::Bytes(bytes.clone()),
            Item::List(_) => Item::List(Vec::new()),
        })
        .collect();
    encode(&Item::List(unsigned), &mut payload);
    let pad = |bytes: &[u8]| {
        let mut out = vec![0u8; 32 - bytes.len().min(32)];
        out.extend_from_slice(bytes);
        out
    };
    let rs = [pad(bytes_of(&fields[10])?), pad(bytes_of(&fields[11])?)].concat();
    let signature = Signature::from_slice(&rs).map_err(|_| "bad signature")?;
    let parity = u8::try_from(number(&fields[9])?).map_err(|_| "bad parity")?;
    let recovery = RecoveryId::from_byte(parity).ok_or("bad parity")?;
    let key = VerifyingKey::recover_from_prehash(&keccak(&payload), &signature, recovery)
        .map_err(|_| "the signature recovers no key")?;
    let point = key.as_affine().to_sec1_point(false);
    Ok(address_of(&keccak(&point.as_bytes()[1..])[12..]))
}

/// Checks and applies a signed transaction; the hash, or why the chain refuses it.
fn take(state: &mut ChainState, raw_hex: &str, chain_id: u64) -> Result<String, String> {
    let raw: Vec<u8> = (2..raw_hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&raw_hex[i..i + 2], 16).map_err(|_| "not hex".to_owned()))
        .collect::<Result<_, _>>()?;
    if raw.first() != Some(&0x02) {
        return Err("only EIP-1559 transactions".to_owned());
    }
    let Some((Item::List(fields), used)) = decode(&raw[1..]) else {
        return Err("bad RLP".to_owned());
    };
    if fields.len() != 12 || used != raw.len() - 1 {
        return Err("bad transaction".to_owned());
    }
    if number(&fields[0])? != u128::from(chain_id) {
        return Err("wrong chain".to_owned());
    }
    let from = sender(&fields)?;
    let nonce = state.nonces.get(&from).copied().unwrap_or(0);
    if number(&fields[1])? != u128::from(nonce) {
        return Err("nonce too low".to_owned());
    }
    let (tip, max_fee) = (number(&fields[2])?, number(&fields[3])?);
    let to = address_of(bytes_of(&fields[5])?);
    let (value, data) = (number(&fields[6])?, bytes_of(&fields[7])?.to_vec());
    let gas_used = if data.is_empty() {
        NATIVE_GAS
    } else {
        TOKEN_GAS
    };
    let gas_price = max_fee.min(BASE_FEE + tip);
    let fee = gas_used * gas_price;
    let funds = state.balances.get(&from).copied().unwrap_or(0);
    if funds < value + fee {
        return Err("insufficient funds".to_owned());
    }
    if !data.is_empty() && !state.contracts.contains(&to) {
        move_token(state, &to, &from, &data)?;
    }
    state.balances.insert(from.clone(), funds - value - fee);
    *state.balances.entry(to).or_insert(0) += value;
    state.nonces.insert(from.clone(), nonce + 1);
    let hash = address_of(&keccak(&raw));
    state.taken.push(Taken {
        from,
        hash: hash.clone(),
        raw: raw_hex.to_owned(),
        gas_used,
        gas_price,
    });
    Ok(hash)
}

/// `transfer(address,uint256)` of a token contract.
fn move_token(
    state: &mut ChainState,
    contract: &str,
    from: &str,
    data: &[u8],
) -> Result<(), String> {
    if data.len() != 68
        || data[..4] != [0xa9, 0x05, 0x9c, 0xbb]
        || data[36..52].iter().any(|b| *b != 0)
    {
        return Err("only transfer calls".to_owned());
    }
    let to = address_of(&data[16..36]);
    let amount = data[52..68]
        .iter()
        .fold(0u128, |n, b| (n << 8) | u128::from(*b));
    let key = (contract.to_owned(), from.to_owned());
    let held = state.tokens.get(&key).copied().unwrap_or(0);
    if held < amount {
        return Err("transfer amount exceeds balance".to_owned());
    }
    state.tokens.insert(key, held - amount);
    *state.tokens.entry((contract.to_owned(), to)).or_insert(0) += amount;
    Ok(())
}
