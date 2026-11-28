//! The trial of a new run from the window (RN03b, ADR 0088): opened only for a run that could start — a known
//! project, an enabled task plugin, targets — without limits or a typed number, and never written as a run. The
//! report gives each planned target its exact estimate and outcome, by its public address only.

use super::tests::{install, profiles, request};
use super::{DryOutcome, StartRunError, dry_report, open_trial_with};
use crate::db::Runs;
use crate::runs::testing::{Bench, allow_all, request as sign_request};
use crate::runs::{TrialBook, TrialOutcome, Word};

#[test]
fn a_trial_opens_for_the_planned_wallets_and_writes_no_run() {
    let bench = Bench::new();
    let plugin = install(&bench, "task", true);
    profiles(&bench);
    let trials = TrialBook::default();
    let (trial, pinned) =
        open_trial_with(&trials, &bench.database, &request(&bench, &plugin, 2)).expect("opens");
    assert_eq!(pinned.plugin_id, plugin);
    assert_eq!(pinned.version.key, "drop");
    assert_eq!(pinned.version.steps, ["eligibility", "claim"]);
    let report = dry_report(&trials, &trial).expect("a report");
    assert_eq!(
        (report.done, report.total, report.going, report.finished),
        (0, 2, true, false)
    );
    assert_eq!(Runs::new(bench.database.clone()).latest_id(), Ok(None));
}

#[test]
fn a_trial_is_refused_for_a_disabled_plugin_an_adapter_or_no_target() {
    let open = |kind: &str, enabled: bool, count: u32| {
        let bench = Bench::new();
        profiles(&bench);
        let plugin = install(&bench, kind, enabled);
        let trials = TrialBook::default();
        let opened = open_trial_with(&trials, &bench.database, &request(&bench, &plugin, count));
        assert_eq!(Runs::new(bench.database.clone()).latest_id(), Ok(None));
        opened.map(|_| ())
    };
    assert_eq!(open("task", false, 2), Err(StartRunError::PluginDisabled));
    assert_eq!(open("adapter", true, 2), Err(StartRunError::NotATask));
    assert_eq!(open("task", true, 0), Err(StartRunError::NoTargets));
}

#[test]
fn the_report_sums_the_estimates_exactly_and_names_the_outcomes() {
    let bench = Bench::new();
    let trials = TrialBook::default();
    let wallets = [
        crate::runs::TrialWallet {
            wallet_id: bench.wallet("native-ethereum"),
            address: String::new(),
        },
        crate::runs::TrialWallet {
            wallet_id: bench.wallet("native-large-value"),
            address: String::new(),
        },
    ];
    let trial = trials.open(&allow_all(), &wallets).expect("opens");
    let first = trials.start_next(&trial).expect("first");
    let estimate = sign_request(&bench, &trial, "native-ethereum");
    let cost = trials.estimate(&bench.pricing, &estimate).expect("one");
    trials.estimate(&bench.pricing, &estimate).expect("two");
    trials.end_target(&trial, &first.id, TrialOutcome::LowBalance);
    let second = trials.start_next(&trial).expect("second");
    trials.end_target(&trial, &second.id, TrialOutcome::Failed(Word::of("proxy")));
    trials.cancel(&trial);

    let report = dry_report(&trials, &trial).expect("a report");
    assert_eq!(
        (report.done, report.total, report.going, report.finished),
        (2, 2, false, true)
    );
    let twice = cost.plus(&cost);
    let (raw, decimals) = twice.raw();
    assert_eq!(
        (report.spend.raw.as_str(), report.spend.decimals),
        (raw, decimals)
    );
    assert_eq!(
        (report.gas.raw.as_str(), report.gas.decimals),
        (raw, decimals)
    );
    assert_eq!(report.targets[0].outcome, DryOutcome::LowBalance);
    assert_eq!(report.targets[1].outcome, DryOutcome::Failed);
    assert_eq!(report.targets[1].reason.as_deref(), Some("proxy"));
    assert!(report.targets[1].spend.is_none(), "nothing estimated");
    let text = serde_json::to_string(&report).expect("serializes");
    assert!(
        !text.contains(&bench.wallet("native-ethereum")),
        "no wallet id"
    );
}

#[test]
fn an_unknown_or_replaced_trial_has_no_report() {
    let trials = TrialBook::default();
    assert!(dry_report(&trials, "nothing").is_none());
}
