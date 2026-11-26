//! The transfers between wallets and exchanges in the bindings (E06, ADR 0065; B01, ADR 0067): the window names
//! wallets by id and never an address, so it cannot ask for a payout anywhere but to a wallet of the database, nor
//! for a deposit anywhere but to a wallet's own deposit address; the only commands of the window that move money
//! are the batch's `startBatch` and `resumeBatch`, each confirmed by the typed number of operations.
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
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-transfers.ts");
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

/// The bodies of `export type <name> = …` and of its `_Serialize` and `_Deserialize` forms, whichever exist.
fn type_body(code: &str, name: &str) -> String {
    let bodies: Vec<&str> = ["", "_Serialize", "_Deserialize"]
        .into_iter()
        .filter_map(|form| {
            let start = code.find(&format!("export type {name}{form} = "))?;
            code[start..].split("\nexport ").next()
        })
        .collect();
    assert!(!bodies.is_empty(), "{name} is in the bindings");
    bodies.join("\n")
}

/// The names of the fields of a type body (`name: type,` lines).
fn fields(body: &str) -> Vec<String> {
    body.lines()
        .filter_map(|line| line.trim().split_once(':'))
        .map(|(name, _)| name.trim_end_matches('?').to_owned())
        .collect()
}

const ADDRESS_FIELDS: [&str; 5] = ["address", "toAddress", "recipient", "memo", "tag"];

#[test]
fn the_dialog_reads_its_options_and_its_plan_by_wallet_ids() {
    let code = generated_code();
    assert!(code.contains("transferOptions: (request: TransferScope_Deserialize"));
    assert!(code.contains("planTransfer: (request: TransferPlanRequest_Deserialize"));
    for name in ["TransferScope", "TransferPlanRequest"] {
        let fields = fields(&type_body(&code, name));
        assert!(fields.iter().any(|field| field == "walletIds"), "{name}");
        for banned in ADDRESS_FIELDS {
            assert!(
                !fields.iter().any(|field| field == banned),
                "{name} has no `{banned}`"
            );
        }
    }
}

#[test]
fn what_the_dialog_gets_back_holds_no_address() {
    let code = generated_code();
    for name in [
        "TransferOptions",
        "TransferToken",
        "TransferAccount",
        "TransferPlan",
    ] {
        let fields = fields(&type_body(&code, name));
        assert!(!fields.is_empty(), "{name}");
        for banned in ADDRESS_FIELDS {
            assert!(
                !fields.iter().any(|field| field == banned),
                "{name} has no `{banned}`"
            );
        }
    }
}

#[test]
fn the_row_menu_reads_its_exchanges_by_wallet_ids_and_gets_no_address() {
    let code = generated_code();
    assert!(code.contains("transferTargets: (walletIds: string[],"));
    for name in ["TransferTargets", "TransferTarget"] {
        let fields = fields(&type_body(&code, name));
        assert!(!fields.is_empty(), "{name}");
        for banned in ADDRESS_FIELDS {
            assert!(
                !fields.iter().any(|field| field == banned),
                "{name} has no `{banned}`"
            );
        }
    }
}

/// The commands of the window by name, lower case.
fn command_names(code: &str) -> Vec<String> {
    let commands = code
        .split("export const commands = {")
        .nth(1)
        .expect("the commands");
    let commands = commands.split("\n};").next().unwrap_or_default();
    commands
        .lines()
        .filter_map(|line| line.trim().split(':').next())
        .filter(|name| name.chars().all(|c| c.is_ascii_alphanumeric()) && !name.is_empty())
        .map(str::to_lowercase)
        .collect()
}

#[test]
fn no_other_command_of_the_window_withdraws_or_deposits() {
    let code = generated_code();
    let names = command_names(&code);
    assert!(
        names.contains(&"startbatch".to_owned()),
        "the names are read"
    );
    for name in names {
        let reads =
            name.starts_with("list") || name.starts_with("pull") || name.contains("address");
        assert!(
            !name.contains("withdraw") && (reads || !name.contains("deposit")),
            "`{name}` would move funds outside a batch"
        );
    }
}

#[test]
fn only_the_batch_moves_money_and_its_request_names_no_address() {
    let code = generated_code();
    assert!(code.contains("startBatch: (request: BatchRequest_Deserialize, typed: number,"));
    assert!(code.contains("resumeBatch: (typed: number,"));
    for name in ["BatchRequest", "BatchLimits"] {
        let fields = fields(&type_body(&code, name));
        assert!(!fields.is_empty(), "{name}");
        for banned in ADDRESS_FIELDS.into_iter().chain(["to", "from"]) {
            assert!(
                !fields.iter().any(|field| field == banned),
                "{name} has no `{banned}`"
            );
        }
    }
    let request = fields(&type_body(&code, "BatchRequest"));
    assert!(request.iter().any(|field| field == "walletIds"));
}
