//! The password of a proxy in the bindings (P05, ADR 0072; S03, ADR 0099): it goes into the core only as `password` of
//! the draft of `checkNewProxy` or of the edit of `checkEditedProxy`; no output type carries it (`ProxyForm` says
//! only whether one is kept) (the list, the page and the results say only whether one is stored).
//! `tests/bindings.rs` keeps the rest.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

/// The generated bindings without comments: comments are documentation, not data.
fn generated_code() -> String {
    // Generated once per test binary: the tests run in parallel, and each writing the same file let one read it
    // half-written by another.
    static TEXT: OnceLock<String> = OnceLock::new();
    let text = TEXT.get_or_init(|| {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-proxies.ts");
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

fn type_block<'a>(code: &'a str, name: &str) -> &'a str {
    let start = code
        .find(&format!("export type {name} ="))
        .unwrap_or_else(|| panic!("no type {name}"));
    let end = code[start..]
        .find('}')
        .map_or(code.len(), |e| start + e + 1);
    &code[start..end]
}

#[test]
fn the_proxy_password_goes_in_only_with_the_draft_of_a_check() {
    let code = generated_code();
    // specta writes the draft twice: the form the window sends (`_Deserialize`) and its `_Serialize` twin.
    assert_eq!(
        code.matches("password?: string | null").count(),
        2,
        "the draft and the edit only"
    );
    // As a field (not the `password` parameter of `exportData`, which is the master password).
    assert_eq!(
        code.matches("\tpassword: string | null,").count(),
        2,
        "their twins only"
    );
    assert!(type_block(&code, "ProxyDraft_Deserialize").contains("password?: string | null"));
    assert!(type_block(&code, "ProxyDraft_Serialize").contains("password: string | null"));
    assert!(type_block(&code, "ProxyEdit_Deserialize").contains("password?: string | null"));
    assert!(type_block(&code, "ProxyEdit_Serialize").contains("password: string | null"));
    let edit = code
        .lines()
        .find(|l| l.contains("checkEditedProxy:"))
        .expect("checkEditedProxy");
    assert!(edit.contains("ProxyEdit_Deserialize"), "{edit}");
    let line = code
        .lines()
        .find(|l| l.contains("checkNewProxy:"))
        .expect("checkNewProxy");
    assert!(
        line.contains("ProxyDraft") && line.contains("__TAURI_INVOKE<ProxyCheckResult_Serialize>"),
        "{line}"
    );
    assert_eq!(
        code.matches("ProxyDraft_Deserialize").count(),
        3,
        "its type, the union and the command"
    );
}

#[test]
fn no_proxy_output_names_a_password_or_its_record() {
    let code = generated_code();
    for name in [
        "ProxyRow_Serialize",
        "ProxyCheckResult_Serialize",
        "ProfileProxyInfo_Serialize",
        "ProxyForm_Serialize",
    ] {
        let block = type_block(&code, name).to_lowercase();
        assert!(
            !block.contains("password") && !block.contains("secret"),
            "{block}"
        );
    }
}
