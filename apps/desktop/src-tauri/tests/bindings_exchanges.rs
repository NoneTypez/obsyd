//! The exchange credentials in the bindings (E02, ADR 0060): the API secret and the passphrase go into the core once,
//! as the requests of `connectExchange`, `addExchangeSubaccount` and `replaceExchangeKeys` (E03), and nothing
//! comes back with them. `tests/bindings.rs` keeps the rest.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

/// The generated bindings without comments: comments are documentation, not data.
fn generated_code() -> String {
    // Generated once per test binary: the tests run in parallel, and each writing the same file let one read it
    // half-written by another.
    static TEXT: OnceLock<String> = OnceLock::new();
    let text = TEXT.get_or_init(|| {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-exchanges.ts");
        obsyd_core::export_bindings(&path).expect("the bindings can be generated");
        fs::read_to_string(path).expect("readable")
    });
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

/// The requests that carry an API secret and a passphrase, each the input of one command and of nothing else
/// (E02 and E03, ADR 0060 and 0061), with what that command returns.
const CARRIERS: [(&str, &str, &str); 3] = [
    (
        "ConnectExchangeRequest",
        "connectExchange: (request: ConnectExchangeRequest_Deserialize",
        "ConnectedExchange_Serialize",
    ),
    (
        "AddSubaccountRequest",
        "addExchangeSubaccount: (request: AddSubaccountRequest_Deserialize",
        "ConnectedExchange_Serialize",
    ),
    (
        "ReplaceKeysRequest",
        "replaceExchangeKeys: (request: ReplaceKeysRequest_Deserialize",
        "KeyPermissions_Serialize",
    ),
];

/// The API secret and the passphrase of an exchange are fields of the three requests only, and each request is an
/// input of its one command: no result and no event carries them.
#[test]
fn the_api_secret_and_the_passphrase_go_into_three_commands_only() {
    let code = generated_code();
    for block in code.split("export type ").skip(1) {
        let name = block.split([' ', '=']).next().unwrap_or_default();
        let body = block.split("\nexport ").next().unwrap_or_default();
        if body.contains("apiSecret") || body.to_lowercase().contains("passphrase") {
            assert!(
                CARRIERS
                    .iter()
                    .any(|(carrier, _, _)| name.starts_with(carrier)),
                "{name} carries an exchange credential"
            );
        }
    }
    for (carrier, command, result) in CARRIERS {
        let users: Vec<&str> = code
            .lines()
            .filter(|l| l.contains(carrier) && !l.starts_with("export type"))
            .collect();
        assert_eq!(users.len(), 1, "{users:?}");
        assert!(
            users[0].contains(command) && users[0].contains(&format!("__TAURI_INVOKE<{result}>")),
            "{users:?}"
        );
    }
    for command in [
        "listExchanges: (options",
        "forgetExchangeAccount: (id: string",
        "disconnectExchange: (exchange: string",
        "listExchangeAccounts: (exchange: string",
    ] {
        assert!(code.contains(command), "no {command}");
    }
}

/// An installed adapter on the exchanges screen (E09b, ADR 0092) is its exchange, its manifest's name and its switch:
/// no code hash, no manifest, no key of an account.
#[test]
fn an_own_exchange_in_the_list_is_named_only() {
    let code = generated_code();
    let block = code
        .split("export type AdapterExchange = ")
        .nth(1)
        .and_then(|rest| rest.split("\nexport ").next())
        .expect("AdapterExchange is in the bindings");
    let fields: Vec<&str> = block
        .split([',', '{', '}'])
        .filter_map(|part| part.split(':').next())
        .map(str::trim)
        .filter(|name| !name.is_empty() && *name != ";")
        .collect();
    assert_eq!(fields, ["exchange", "name", "enabled"]);
    assert!(
        code.contains("adapters: AdapterExchange[]"),
        "the list has no adapters"
    );
}
