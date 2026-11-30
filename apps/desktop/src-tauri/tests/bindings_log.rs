//! The journal in the bindings (L01, ADR 0094): its commands take filters, a place or a run id, and no type the
//! window reads about a line or an audit record carries a key, a signature, a hash or the text of a request.
//! `tests/bindings.rs` keeps the banned words out of every type.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

fn generated() -> &'static str {
    static TEXT: OnceLock<String> = OnceLock::new();
    TEXT.get_or_init(|| {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-log.ts");
        obsyd_core::export_bindings(&path).expect("the bindings can be generated");
        fs::read_to_string(path).expect("readable")
    })
}

fn command_line(name: &str) -> &'static str {
    generated()
        .lines()
        .find(|line| line.trim_start().starts_with(&format!("{name}: (")))
        .unwrap_or_else(|| panic!("no command {name}"))
}

fn type_block(name: &str) -> &'static str {
    let code = generated();
    let start = code
        .find(&format!("export type {name} ="))
        .unwrap_or_else(|| panic!("no type {name}"));
    let end = code[start..].find("\n\n").map_or(code.len(), |e| start + e);
    &code[start..end]
}

#[test]
fn the_journal_commands_take_filters_a_place_or_a_run() {
    let expected = [
        (
            "logEvents",
            "logEvents: (query: LogQuery_Deserialize, options?: InvokeOptions)",
        ),
        (
            "logCounts",
            "logCounts: (run: string | null, options?: InvokeOptions)",
        ),
        ("logFilters", "logFilters: (options?: InvokeOptions)"),
        (
            "markLogSeen",
            "markLogSeen: (seq: number, options?: InvokeOptions)",
        ),
        (
            "auditLog",
            "auditLog: (request: AuditRequest_Deserialize, options?: InvokeOptions)",
        ),
    ];
    for (name, line) in expected {
        assert!(command_line(name).contains(line), "{}", command_line(name));
    }
}

#[test]
fn no_journal_type_carries_a_key_a_signature_a_hash_or_a_request() {
    let types = [
        "LogLine_Serialize",
        "LogEventsPage_Serialize",
        "LogRunRef_Serialize",
        "LogCounts",
        "LogFilters_Serialize",
        "AuditRow_Serialize",
        "AuditObject_Serialize",
        "AuditWallet_Serialize",
        "AuditAccount",
        "PermitRun_Serialize",
        "AuditPage_Serialize",
    ];
    for name in types {
        let block = type_block(name).to_lowercase();
        for word in [
            "signature",
            "hash",
            "request",
            "details",
            "login",
            "apikey",
            "message",
        ] {
            assert!(!block.contains(word), "{name} names {word}: {block}");
        }
    }
}
