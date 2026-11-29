//! The runs of the window in the bindings (RN02, ADR 0086): the list, pause and resume take a run id at most, and no
//! type the window reads about a run carries an address, a key, a hash, a signature or the text of an event.
//! `tests/bindings.rs` keeps the rest.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

fn generated() -> &'static str {
    static TEXT: OnceLock<String> = OnceLock::new();
    TEXT.get_or_init(|| {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-runs.ts");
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
fn the_runs_commands_take_a_run_id_at_most() {
    assert!(command_line("listRuns").contains("listRuns: (options?: InvokeOptions)"));
    for name in ["pauseRun", "resumeRun"] {
        assert!(
            command_line(name)
                .contains(&format!("{name}: (runId: string, options?: InvokeOptions)")),
            "{}",
            command_line(name)
        );
    }
}

#[test]
fn no_run_type_of_the_window_carries_an_address_a_key_or_an_event_text() {
    for name in ["RunRow", "RunsChanged", "RunState", "RunActions"] {
        let block = type_block(name).to_lowercase();
        for banned in [
            "address",
            "key",
            "hash",
            "signature",
            "secret",
            "password",
            "message",
            "wallet",
        ] {
            assert!(!block.contains(banned), "{name} has {banned}: {block}");
        }
    }
}

/// RN03 (ADR 0087): the plan of a new run names a target and the wallet that signs it by its public address only;
/// the start takes the choices, the limits and the typed number, and no type of a new run carries a key, a proxy or
/// a secret.
#[test]
fn a_new_run_carries_no_secret_and_starts_with_the_typed_number() {
    assert!(
        command_line("startRun")
            .contains("startRun: (run: StartRun_Deserialize, options?: InvokeOptions)")
    );
    assert!(type_block("StartRun_Deserialize").contains("typed: number"));
    for name in [
        "RunPlan",
        "PlannedTarget",
        "SkippedTarget",
        "RunRequest",
        "StartRun",
        "RunLimitsInput",
        "RunDraft",
    ] {
        let block = type_block(name).to_lowercase();
        for banned in ["key", "secret", "password", "proxy", "signature", "hash"] {
            assert!(
                !block.contains(banned),
                "{name} carries «{banned}»: {block}"
            );
        }
    }
}

/// RN03b (ADR 0088): the trial takes the plan's choices and gives back estimates and outcomes by the target's public
/// address; no type of it carries a wallet id, a key, a hash, a signature or a secret.
#[test]
fn a_trial_reports_by_public_address_and_carries_no_secret() {
    assert!(
        command_line("dryRun")
            .contains("dryRun: (request: RunRequest_Deserialize, options?: InvokeOptions)")
            || command_line("dryRun")
                .contains("dryRun: (request: RunRequest, options?: InvokeOptions)"),
        "{}",
        command_line("dryRun")
    );
    for name in ["dryRunReport", "cancelDryRun"] {
        assert!(
            command_line(name).contains(&format!(
                "{name}: (trialId: string, options?: InvokeOptions)"
            )),
            "{}",
            command_line(name)
        );
    }
    for name in ["DryRunReport", "DryTarget", "DryRunProgress", "DryOutcome"] {
        let block = type_block(name).to_lowercase();
        for banned in [
            "walletid",
            "key",
            "hash",
            "signature",
            "secret",
            "password",
            "proxy",
            "raw\": \"0x",
        ] {
            assert!(!block.contains(banned), "{name} has {banned}: {block}");
        }
    }
}

/// RN04 (ADR 0089): the run card reads a run by its id, names a target by its profile (or a pool wallet by its
/// label or public address, never as a field named so), gives the log as catalog events and their checked values,
/// and starts a follow-up with the typed number of its targets.
#[test]
fn the_run_card_carries_no_secret_and_a_follow_up_is_typed() {
    for name in ["runDetail", "stopRun", "retryFailedItems"] {
        assert!(
            command_line(name)
                .contains(&format!("{name}: (runId: string, options?: InvokeOptions)")),
            "{}",
            command_line(name)
        );
    }
    assert!(command_line("goingRuns").contains("goingRuns: (options?: InvokeOptions)"));
    assert!(type_block("FollowUp").contains("typed: number"));
    for name in [
        "RunDetail",
        "RunTargetRow",
        "RunLogLine",
        "RunLogPage",
        "LogVar",
        "GoingRunRow",
        "TargetsThrough",
        "RunLogged",
    ] {
        let serialized = format!("{name}_Serialize");
        let shown = if generated().contains(&format!("export type {serialized} =")) {
            serialized
        } else {
            name.to_owned()
        };
        let block = type_block(&shown).to_lowercase();
        for banned in [
            "address",
            "key",
            "hash",
            "signature",
            "secret",
            "password",
            "message",
            "wallet",
        ] {
            assert!(!block.contains(banned), "{name} has {banned}: {block}");
        }
    }
}

#[test]
fn the_window_tells_the_notifications_its_language_and_nothing_more() {
    assert!(
        command_line("setNoticeLanguage")
            .contains("setNoticeLanguage: (lang: NoticeLanguage, options?: InvokeOptions)"),
        "{}",
        command_line("setNoticeLanguage")
    );
    assert_eq!(
        type_block("NoticeLanguage"),
        "export type NoticeLanguage = \"en\" | \"ru\";"
    );
}
