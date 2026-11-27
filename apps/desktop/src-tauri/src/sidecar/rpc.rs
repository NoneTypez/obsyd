//! Protocol v1 between the core and the sidecar (ADR 0028): JSON-RPC 2.0, one UTF-8 message per line ending
//! in `\n`. Both sides send requests; a message with `method` is a request, one without is a response. Each
//! side numbers its own requests. Error messages are fixed texts: they never carry a value of the request.

use std::fmt;
use std::io::{BufRead, Read};

use serde_json::{Value, json};

pub const PROTOCOL_VERSION: u64 = 1;
/// The longest line either side accepts.
pub const MAX_FRAME_BYTES: usize = 1 << 20;

#[derive(Debug, Clone, PartialEq)]
pub enum Message {
    Request {
        id: u64,
        method: String,
        params: Value,
    },
    Response {
        id: u64,
        outcome: Result<Value, RpcError>,
    },
    /// A message without an id: nobody answers it (X01, ADR 0029).
    Notification { method: String, params: Value },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RpcError {
    pub code: i64,
    pub message: String,
}

impl RpcError {
    pub fn new(code: ErrorCode) -> Self {
        Self {
            code: code.code(),
            message: code.message().to_owned(),
        }
    }
}

impl fmt::Display for RpcError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} ({})", self.message, self.code)
    }
}

/// The codes of protocol v1: the standard ones of JSON-RPC and ours from -32010.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorCode {
    ParseError,
    InvalidRequest,
    MethodNotFound,
    InvalidParams,
    Internal,
    Locked,
    UnknownAccount,
    ExchangeMismatch,
    MalformedRequest,
    UnsupportedExchange,
    SigningFailed,
    ExchangeRefused,
    Busy,
    /// The network node did not answer, or answered with an error (N01).
    NetworkUnavailable,
    /// No running run allows this wallet (RN01a).
    RunNotAllowed,
    /// The run stopped at a limit (RN01a).
    RunStopped,
    /// The transaction is not what its claim says, or not on the claimed network (RN01a).
    ClaimMismatch,
    /// An address of the transaction is not on the run's allow list (RN01a).
    NotAllowlisted,
    /// The fee cannot be valued in USD, so the spend limit cannot be checked (RN01a).
    NoPrice,
    /// The core does not sign for this host (E01, Q34).
    HostNotAllowed,
    /// The time of the exchange request is outside the signing window (E01, Q34).
    StaleTimestamp,
    /// The exchange operation is not a read and no run allows it (E01, Q34).
    OperationNotAllowed,
    /// The exchange refused the API key or its signature (E01).
    ExchangeAuth,
    /// The API key lacks a permission the request needs (E01).
    ExchangePermission,
    /// The person paused the run: nothing is signed until it resumes (RN01b).
    RunPaused,
    /// The run stopped at its spend, action or time limit (PL02: a plugin tells it from a stop).
    RunLimit,
    /// Nothing of the kind is stored for the target of a plugin's call: no account, token or connection (PL07).
    NotFound,
}

impl ErrorCode {
    pub fn code(self) -> i64 {
        match self {
            Self::ParseError => -32700,
            Self::InvalidRequest => -32600,
            Self::MethodNotFound => -32601,
            Self::InvalidParams => -32602,
            Self::Internal => -32603,
            Self::Locked => -32010,
            Self::UnknownAccount => -32011,
            Self::ExchangeMismatch => -32012,
            Self::MalformedRequest => -32013,
            Self::UnsupportedExchange => -32014,
            Self::SigningFailed => -32015,
            Self::ExchangeRefused => -32016,
            Self::Busy => -32017,
            Self::NetworkUnavailable => -32018,
            Self::RunNotAllowed => -32019,
            Self::RunStopped => -32020,
            Self::ClaimMismatch => -32021,
            Self::NotAllowlisted => -32022,
            Self::NoPrice => -32023,
            Self::HostNotAllowed => -32024,
            Self::StaleTimestamp => -32025,
            Self::OperationNotAllowed => -32026,
            Self::ExchangeAuth => -32027,
            Self::ExchangePermission => -32028,
            Self::RunPaused => -32029,
            Self::RunLimit => -32030,
            Self::NotFound => -32031,
        }
    }

    pub fn message(self) -> &'static str {
        match self {
            Self::ParseError => "the message is not JSON",
            Self::InvalidRequest => "the message is not a JSON-RPC 2.0 request",
            Self::MethodNotFound => "there is no such method",
            Self::InvalidParams => "the parameters do not fit the method",
            Self::Internal => "the call failed",
            Self::Locked => "the vault is locked",
            Self::UnknownAccount => "there is no such exchange account",
            Self::ExchangeMismatch => "the account belongs to another exchange",
            Self::MalformedRequest => "the request does not follow the signing scheme",
            Self::UnsupportedExchange => "the exchange is not supported",
            Self::SigningFailed => "the request could not be signed",
            Self::ExchangeRefused => "the exchange refused the request",
            Self::Busy => "the core is busy, try again",
            Self::NetworkUnavailable => "the network request failed",
            Self::RunNotAllowed => "no running run allows this request",
            Self::RunStopped => "the run has stopped",
            Self::ClaimMismatch => "the transaction does not match its claim",
            Self::NotAllowlisted => "the address is not allowed in this run",
            Self::NoPrice => "the fee has no USD price",
            Self::HostNotAllowed => "the request does not go to a host of the exchange",
            Self::StaleTimestamp => "the time of the request is outside the signing window",
            Self::OperationNotAllowed => "the operation is not allowed outside a run",
            Self::ExchangeAuth => "the exchange refused the API key",
            Self::ExchangePermission => "the API key lacks a permission",
            Self::RunPaused => "the run is paused",
            Self::RunLimit => "the run reached a limit",
            Self::NotFound => "nothing of the kind is stored",
        }
    }
}

/// Why a line is not a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FrameError {
    TooLong,
    Truncated,
    NotJson,
    NotJsonRpc,
    Io,
}

impl fmt::Display for FrameError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::TooLong => "the line is longer than the limit",
            Self::Truncated => "the stream ended inside a line",
            Self::NotJson => "the line is not JSON",
            Self::NotJsonRpc => "the line is not a JSON-RPC 2.0 message",
            Self::Io => "the pipe failed",
        })
    }
}

pub fn encode(message: &Message) -> Vec<u8> {
    let value = match message {
        Message::Request { id, method, params } => {
            json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params})
        }
        Message::Notification { method, params } => {
            json!({"jsonrpc": "2.0", "method": method, "params": params})
        }
        Message::Response {
            id,
            outcome: Ok(result),
        } => {
            json!({"jsonrpc": "2.0", "id": id, "result": result})
        }
        Message::Response {
            id,
            outcome: Err(error),
        } => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": {"code": error.code, "message": error.message},
        }),
    };
    let mut line = serde_json::to_vec(&value).expect("a JSON value serializes");
    line.push(b'\n');
    line
}

pub fn decode(line: &[u8]) -> Result<Message, FrameError> {
    let value: Value = serde_json::from_slice(line).map_err(|_| FrameError::NotJson)?;
    if value.get("jsonrpc") != Some(&json!("2.0")) {
        return Err(FrameError::NotJsonRpc);
    }
    let id = value
        .get("id")
        .map(|id| id.as_u64().ok_or(FrameError::NotJsonRpc));
    if let Some(method) = value.get("method") {
        let method = method.as_str().ok_or(FrameError::NotJsonRpc)?.to_owned();
        let params = value.get("params").cloned().unwrap_or_else(|| json!({}));
        return Ok(match id {
            Some(id) => Message::Request {
                id: id?,
                method,
                params,
            },
            None => Message::Notification { method, params },
        });
    }
    let id = id.ok_or(FrameError::NotJsonRpc)??;
    let outcome = match (value.get("result"), value.get("error")) {
        (Some(result), None) => Ok(result.clone()),
        (None, Some(error)) => Err(RpcError {
            code: error
                .get("code")
                .and_then(Value::as_i64)
                .ok_or(FrameError::NotJsonRpc)?,
            message: error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_owned(),
        }),
        _ => return Err(FrameError::NotJsonRpc),
    };
    Ok(Message::Response { id, outcome })
}

/// Reads one line without its `\n`; `None` at the end of the stream.
pub fn read_frame(reader: &mut impl BufRead, max: usize) -> Result<Option<Vec<u8>>, FrameError> {
    let mut line = Vec::new();
    let limit = u64::try_from(max).unwrap_or(u64::MAX).saturating_add(1);
    let read = reader
        .take(limit)
        .read_until(b'\n', &mut line)
        .map_err(|_| FrameError::Io)?;
    if read == 0 {
        return Ok(None);
    }
    if line.last() == Some(&b'\n') {
        line.pop();
        return Ok(Some(line));
    }
    Err(if line.len() > max {
        FrameError::TooLong
    } else {
        FrameError::Truncated
    })
}
