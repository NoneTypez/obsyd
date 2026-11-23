//! The transfers between wallets and exchanges in the bindings (E06, ADR 0065): the window names wallets by id
//! and never an address, so it cannot ask for a payout anywhere but to a wallet of the database; and until the
//! batch (B01) no command of the window withdraws or deposits at all. `tests/bindings.rs` keeps the rest.

use std::fs;
use std::path::Path;

/// The generated bindings without comments: comments are documentation, not data.
fn generated_code() -> String {
    let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-transfers.ts");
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

#[test]
fn no_command_of_the_window_withdraws_or_deposits_yet() {
    let code = generated_code();
    let commands = code
        .split("export const commands = {")
        .nth(1)
        .expect("the commands");
    let commands = commands.split("\n};").next().unwrap_or_default();
    for line in commands.lines() {
        let name = line
            .trim()
            .split(':')
            .next()
            .unwrap_or_default()
            .to_lowercase();
        let reads =
            name.starts_with("list") || name.starts_with("pull") || name.contains("address");
        assert!(
            !name.contains("withdraw") && (reads || !name.contains("deposit")),
            "`{name}` would move funds: E06 has no such command (B01 brings them)"
        );
    }
}
