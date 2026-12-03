//! The dashboard overview in the bindings (B03, ADR 0105): `dashboardOverview` takes nothing and answers counts, the
//! public rows of the top wallets (`WalletRow`, the same as the wallets list) and four yes/no steps; no type of it
//! names a secret. `tests/bindings.rs` keeps the portfolio reads of D03.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

fn generated() -> &'static str {
    static TEXT: OnceLock<String> = OnceLock::new();
    TEXT.get_or_init(|| {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-dashboard.ts");
        obsyd_core::export_bindings(&path).expect("the bindings can be generated");
        fs::read_to_string(path).expect("readable")
    })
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
fn the_overview_takes_nothing() {
    assert!(
        generated()
            .lines()
            .any(|line| line.contains("dashboardOverview: (options?: InvokeOptions)")),
        "dashboardOverview() takes nothing"
    );
}

#[test]
fn the_overview_answers_counts_public_rows_and_steps() {
    let shape = type_block("DashboardOverview_Serialize");
    for field in [
        "wallets: number",
        "unpriced: number",
        "top: WalletRow_Serialize[]",
        "setup: SetupProgress",
        "stats: DashboardStats",
        "todo: TodoRow[]",
    ] {
        assert!(shape.contains(field), "no {field} in {shape}");
    }
    let setup = type_block("SetupProgress");
    for field in [
        "profile: boolean",
        "keys: boolean",
        "sources: boolean",
        "backup: boolean",
    ] {
        assert!(setup.contains(field), "no {field} in {setup}");
    }
}

/// B04 (ADR 0106): the statistics are counts; a To Do row names a task, its project and how many profiles are left.
#[test]
fn the_overview_answers_statistics_and_the_todo_list() {
    let stats = type_block("DashboardStats");
    for field in [
        "profiles: number",
        "networks: number",
        "exchangeAccounts: number",
        "runsDone: number",
        "runsWithErrors: number",
    ] {
        assert!(stats.contains(field), "no {field} in {stats}");
    }
    let todo = type_block("TodoRow");
    for field in [
        "taskId: string",
        "task: string",
        "projectId: string",
        "project: string",
        "left: number",
        "total: number",
    ] {
        assert!(todo.contains(field), "no {field} in {todo}");
    }
    assert!(!todo.contains("address"), "a To Do row names no address");
}

#[test]
fn no_type_of_the_overview_names_a_secret() {
    for name in [
        "DashboardOverview_Serialize",
        "SetupProgress",
        "DashboardStats",
        "TodoRow",
    ] {
        let block = type_block(name).to_lowercase();
        for word in ["secret", "password", "seed", "private"] {
            assert!(!block.contains(word), "{name} names {word}");
        }
    }
}
