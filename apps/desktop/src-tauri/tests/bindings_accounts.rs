//! The password or token of a profile account in the bindings (P04, ADR 0071): it goes into the core as `secret` of
//! the requests of `addProfileAccount` and `updateProfileAccount`; no output type carries it, and it comes back
//! only through `revealAccountSecret` after the master password. `tests/bindings.rs` keeps the rest.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

/// The generated bindings without comments: comments are documentation, not data.
fn generated_code() -> String {
    // Generated once per test binary: the tests run in parallel, and each writing the same file let one read it
    // half-written by another.
    static TEXT: OnceLock<String> = OnceLock::new();
    let text = TEXT.get_or_init(|| {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-accounts.ts");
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

/// The two account commands take the request that carries the secret and return no secret.
#[test]
fn the_account_requests_are_the_input_of_their_commands_only() {
    let code = generated_code();
    for (command, request, result) in [
        (
            "addProfileAccount:",
            "NewAccountRequest_Deserialize",
            "__TAURI_INVOKE<string>",
        ),
        (
            "updateProfileAccount:",
            "AccountChange_Deserialize",
            "__TAURI_INVOKE<null>",
        ),
    ] {
        let line = code
            .lines()
            .find(|l| l.contains(command))
            .unwrap_or_else(|| panic!("no {command}"));
        assert!(line.contains(request) && line.contains(result), "{line}");
        assert_eq!(
            code.matches(request).count(),
            3,
            "{request}: its type, the union and the command"
        );
    }
}

/// The password or token of a profile account is input only (P04, ADR 0071): `secret` sits in the two account
/// requests and nowhere else; no output type carries it.
#[test]
fn the_account_secret_goes_in_only_with_its_two_requests() {
    let code = generated_code();
    // specta writes each request twice: the form the window sends (`_Deserialize`) and its `_Serialize` twin.
    assert_eq!(
        code.matches("secret?: string | null").count(),
        2,
        "two requests"
    );
    assert_eq!(
        code.matches("secret: string | null").count(),
        2,
        "their twins"
    );
    for request in ["NewAccountRequest", "AccountChange"] {
        let head = format!("export type {request}_Deserialize = {{");
        let start = code.find(&head).unwrap_or_else(|| panic!("no {request}"));
        let body = &code[start..code[start..].find('}').map_or(code.len(), |e| start + e)];
        assert!(body.contains("secret?: string | null"), "{body}");
    }
    let row = code
        .find("export type ProfileAccountRow")
        .expect("the account row");
    let body = &code[row..code[row..].find('}').map_or(code.len(), |e| row + e)];
    assert!(
        body.contains("stored: boolean") && !body.contains("secret"),
        "{body}"
    );
}
