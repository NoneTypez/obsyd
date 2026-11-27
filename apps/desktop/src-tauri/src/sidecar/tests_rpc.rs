//! Protocol v1 of the sidecar (ADR 0028): JSON-RPC 2.0, one message per line.

use std::io::BufReader;

use serde_json::json;

use super::rpc::*;

#[test]
fn a_request_is_one_line_of_json_rpc_2() {
    let line = encode(&Message::Request {
        id: 7,
        method: "ping".to_owned(),
        params: json!({}),
    });
    assert_eq!(line.last(), Some(&b'\n'));
    assert_eq!(line.iter().filter(|&&b| b == b'\n').count(), 1);
    let value: serde_json::Value = serde_json::from_slice(&line).expect("json");
    assert_eq!(
        value,
        json!({"jsonrpc": "2.0", "id": 7, "method": "ping", "params": {}})
    );
}

#[test]
fn responses_carry_a_result_or_an_error() {
    let ok = encode(&Message::Response {
        id: 1,
        outcome: Ok(json!({"pong": true})),
    });
    let ok: serde_json::Value = serde_json::from_slice(&ok).expect("json");
    assert_eq!(
        ok,
        json!({"jsonrpc": "2.0", "id": 1, "result": {"pong": true}})
    );
    let failed = encode(&Message::Response {
        id: 2,
        outcome: Err(RpcError::new(ErrorCode::Locked)),
    });
    let failed: serde_json::Value = serde_json::from_slice(&failed).expect("json");
    assert_eq!(failed["error"]["code"], json!(-32010));
    assert_eq!(failed["error"]["message"], json!("the vault is locked"));
}

#[test]
fn a_line_with_a_method_is_a_request_and_one_without_is_a_response() {
    let request =
        decode(br#"{"jsonrpc":"2.0","id":3,"method":"sign_exchange_request","params":{"a":1}}"#);
    assert_eq!(
        request,
        Ok(Message::Request {
            id: 3,
            method: "sign_exchange_request".to_owned(),
            params: json!({"a": 1}),
        })
    );
    let response = decode(br#"{"jsonrpc":"2.0","id":4,"error":{"code":-32601,"message":"x"}}"#);
    assert_eq!(
        response,
        Ok(Message::Response {
            id: 4,
            outcome: Err(RpcError {
                code: -32601,
                message: "x".to_owned(),
            }),
        })
    );
}

#[test]
fn malformed_lines_are_typed_errors() {
    assert_eq!(decode(b"not json"), Err(FrameError::NotJson));
    assert_eq!(
        decode(br#"{"id":1,"method":"ping"}"#),
        Err(FrameError::NotJsonRpc)
    );
    assert_eq!(
        decode(br#"{"jsonrpc":"2.0","method":7}"#),
        Err(FrameError::NotJsonRpc)
    );
    assert_eq!(
        decode(br#"{"jsonrpc":"2.0","id":"one","method":"ping"}"#),
        Err(FrameError::NotJsonRpc)
    );
    assert_eq!(
        decode(br#"{"jsonrpc":"2.0","id":1}"#),
        Err(FrameError::NotJsonRpc)
    );
}

#[test]
fn a_line_with_a_method_and_no_id_is_a_notification() {
    let line = br#"{"jsonrpc":"2.0","method":"log","params":{"level":"info","text":"ready"}}"#;
    assert_eq!(
        decode(line),
        Ok(Message::Notification {
            method: "log".to_owned(),
            params: json!({"level": "info", "text": "ready"}),
        })
    );
    let encoded = encode(&Message::Notification {
        method: "log".to_owned(),
        params: json!({}),
    });
    let value: serde_json::Value = serde_json::from_slice(&encoded).expect("json");
    assert_eq!(
        value,
        json!({"jsonrpc": "2.0", "method": "log", "params": {}})
    );
}

#[test]
fn frames_are_read_line_by_line_up_to_the_limit() {
    let text = b"{\"a\":1}\n{\"b\":2}\n".to_vec();
    let mut reader = BufReader::new(&text[..]);
    assert_eq!(read_frame(&mut reader, 64), Ok(Some(b"{\"a\":1}".to_vec())));
    assert_eq!(read_frame(&mut reader, 64), Ok(Some(b"{\"b\":2}".to_vec())));
    assert_eq!(read_frame(&mut reader, 64), Ok(None));
    let long = [b'x'; 100];
    let mut reader = BufReader::new(&long[..]);
    assert_eq!(read_frame(&mut reader, 64), Err(FrameError::TooLong));
}

#[test]
fn error_codes_are_the_standard_ones_and_ours_from_minus_32010() {
    let codes: Vec<i64> = [
        ErrorCode::ParseError,
        ErrorCode::InvalidRequest,
        ErrorCode::MethodNotFound,
        ErrorCode::InvalidParams,
        ErrorCode::Internal,
        ErrorCode::Locked,
        ErrorCode::UnknownAccount,
        ErrorCode::ExchangeMismatch,
        ErrorCode::MalformedRequest,
        ErrorCode::UnsupportedExchange,
        ErrorCode::SigningFailed,
        ErrorCode::ExchangeRefused,
        ErrorCode::Busy,
        ErrorCode::NetworkUnavailable,
        ErrorCode::RunNotAllowed,
        ErrorCode::RunStopped,
        ErrorCode::ClaimMismatch,
        ErrorCode::NotAllowlisted,
        ErrorCode::NoPrice,
    ]
    .into_iter()
    .map(ErrorCode::code)
    .collect();
    assert_eq!(
        codes,
        [
            -32700, -32600, -32601, -32602, -32603, -32010, -32011, -32012, -32013, -32014, -32015,
            -32016, -32017, -32018, -32019, -32020, -32021, -32022, -32023
        ]
    );
    assert_eq!(PROTOCOL_VERSION, 1);
    assert_eq!(MAX_FRAME_BYTES, 1 << 20);
}

/// Every code of protocol v1, in the order of `rpc.ts`.
const OUR_CODES: [ErrorCode; 27] = [
    ErrorCode::ParseError,
    ErrorCode::InvalidRequest,
    ErrorCode::MethodNotFound,
    ErrorCode::InvalidParams,
    ErrorCode::Internal,
    ErrorCode::Locked,
    ErrorCode::UnknownAccount,
    ErrorCode::ExchangeMismatch,
    ErrorCode::MalformedRequest,
    ErrorCode::UnsupportedExchange,
    ErrorCode::SigningFailed,
    ErrorCode::ExchangeRefused,
    ErrorCode::Busy,
    ErrorCode::NetworkUnavailable,
    ErrorCode::RunNotAllowed,
    ErrorCode::RunStopped,
    ErrorCode::ClaimMismatch,
    ErrorCode::NotAllowlisted,
    ErrorCode::NoPrice,
    ErrorCode::HostNotAllowed,
    ErrorCode::StaleTimestamp,
    ErrorCode::OperationNotAllowed,
    ErrorCode::ExchangeAuth,
    ErrorCode::ExchangePermission,
    ErrorCode::RunPaused,
    ErrorCode::RunLimit,
    ErrorCode::NotFound,
];

#[test]
fn the_sidecar_uses_the_same_codes_and_texts() {
    let source = include_str!("../../../../../packages/sidecar/src/rpc.ts");
    let codes = OUR_CODES;
    for code in codes {
        let name = format!("{code:?}");
        assert!(
            source.contains(&format!("{name}: {},", code.code())),
            "rpc.ts lacks the code of {name}"
        );
        assert!(
            source.contains(&format!("[ErrorCode.{name}]: \"{}\",", code.message())),
            "rpc.ts lacks the text of {name}"
        );
    }
    let in_sidecar = source
        .lines()
        .filter(|line| line.trim_start().starts_with("[ErrorCode."))
        .count();
    assert_eq!(
        in_sidecar,
        codes.len(),
        "rpc.ts and rpc.rs list other codes"
    );
    assert!(source.contains(&format!("PROTOCOL_VERSION = {PROTOCOL_VERSION};")));
}
