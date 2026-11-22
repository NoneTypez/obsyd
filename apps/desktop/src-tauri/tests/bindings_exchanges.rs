//! The exchange credentials in the bindings (E02, ADR 0060): the API secret and the passphrase go into the core once,
//! as the request of `connectExchange`, and nothing comes back with them. `tests/bindings.rs` keeps the rest.

use std::fs;
use std::path::Path;

/// The generated bindings without comments: comments are documentation, not data.
fn generated_code() -> String {
    let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-exchanges.ts");
    obsyd_core::export_bindings(&path).expect("the bindings can be generated");
    let text = fs::read_to_string(path).expect("readable");
    let mut code = String::new();
    let mut rest = text.as_str();
    while let Some(start) = rest.find("/*") {
        code.push_str(&rest[..start]);
        let end = rest[start..]
            .find("*/")
            .map_or(rest.len(), |e| start + e + 2);
        rest = &rest[end..];
    }
    code.push_str(rest);
    code.lines()
        .map(|line| line.split("//").next().unwrap_or(""))
        .collect::<Vec<_>>()
        .join("\n")
}

/// The API secret and the passphrase of an exchange (E02, ADR 0060) are fields of one type only, the request of
/// `connectExchange`, and that request is an input of that one command: no result and no event carries them.
#[test]
fn the_api_secret_and_the_passphrase_go_into_connect_exchange_only() {
    let code = generated_code();
    for block in code.split("export type ").skip(1) {
        let name = block.split([' ', '=']).next().unwrap_or_default();
        let body = block.split("\nexport ").next().unwrap_or_default();
        if body.contains("apiSecret") || body.to_lowercase().contains("passphrase") {
            assert!(
                name.starts_with("ConnectExchangeRequest"),
                "{name} carries an exchange credential"
            );
        }
    }
    let users: Vec<&str> = code
        .lines()
        .filter(|l| l.contains("ConnectExchangeRequest") && !l.starts_with("export type"))
        .collect();
    assert_eq!(users.len(), 1, "{users:?}");
    assert!(
        users[0].contains("connectExchange: (request: ConnectExchangeRequest_Deserialize")
            && users[0].contains("__TAURI_INVOKE<ConnectedExchange_Serialize>"),
        "{users:?}"
    );
    for command in [
        "listExchanges: (options",
        "forgetExchangeAccount: (id: string",
        "disconnectExchange: (exchange: string",
    ] {
        assert!(code.contains(command), "no {command}");
    }
}
