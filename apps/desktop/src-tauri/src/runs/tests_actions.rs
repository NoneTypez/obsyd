//! Criterion 1 of RN01b: every action of a run is a line of `run_events`. An action is a signature the core gave
//! (ADR 0051): a transaction of a permit, an exchange order, an exchange withdrawal. For each kind of run the
//! lines `signed` are exactly the actions the run counted, each naming its target when the run has targets; the
//! start, the refusals and the stop at a limit are lines too.

use super::testing::{Bench, claim, request};

/// The vectors on networks with a price of their coin.
const NAMES: [&str; 3] = [
    "native-ethereum",
    "token-transfer-arbitrum",
    "token-approve-optimism",
];
use super::{tests_orders, tests_withdrawals};
use crate::db::{RunEvent, Runs};

fn events(bench: &Bench, run: &str) -> Vec<RunEvent> {
    Runs::new(bench.database.clone())
        .events(run)
        .expect("events")
}

fn signed(events: &[RunEvent]) -> Vec<&RunEvent> {
    events
        .iter()
        .filter(|e| e.message.starts_with("signed;"))
        .collect()
}

fn actions_done(bench: &Bench, run: &str) -> usize {
    let done = Runs::new(bench.database.clone())
        .get(run)
        .expect("the run")
        .actions_done;
    usize::try_from(done).expect("a small count")
}

#[test]
fn every_signature_of_a_permit_is_a_line_naming_its_target() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES));
    for name in NAMES {
        bench.sign(&request(&bench, &run, name)).expect("signs");
    }
    let mut wrong = request(&bench, &run, "native-ethereum");
    wrong.claim = claim(super::testing::RECIPIENT, "1", None);
    assert!(bench.sign(&wrong).is_err(), "a refusal is no action");
    let all = events(&bench, &run);
    assert!(
        all[0]
            .message
            .starts_with("start; limit=800; actions=150; hours=6")
    );
    let lines = signed(&all);
    assert_eq!(lines.len(), NAMES.len());
    assert_eq!(lines.len(), actions_done(&bench, &run));
    let items = bench.book.items_of(&run);
    for (line, name) in lines.iter().zip(NAMES) {
        let item = items
            .iter()
            .find(|it| it.wallet_id.as_deref() == Some(bench.wallet(name).as_str()))
            .expect("the wallet's item");
        assert_eq!(line.item.as_deref(), Some(item.id.as_str()), "{name}");
        assert_eq!(item.actions, 1, "{name}");
        assert!(line.message.contains("; hash=0x"), "{}", line.message);
    }
    let refusals = all.iter().filter(|e| e.message == "refused; reason=claim");
    assert_eq!(refusals.count(), 1);
}

#[test]
fn the_signature_that_uses_the_last_action_is_a_line_before_the_stop() {
    let mut bench = Bench::new();
    let permit = crate::runs::Permit {
        plugin: None,
        limits: crate::limits::LimitInput {
            max_actions: Some(2),
            ..crate::limits::LimitInput::defaults()
        },
        ..bench.permit(&NAMES)
    };
    let run = bench.approve(&permit);
    for name in &NAMES[..2] {
        bench.sign(&request(&bench, &run, name)).expect("signs");
    }
    let all = events(&bench, &run);
    assert_eq!(signed(&all).len(), 2);
    let tail: Vec<&str> = all
        .iter()
        .rev()
        .take(2)
        .map(|e| e.message.as_str())
        .collect();
    assert_eq!(
        tail,
        vec!["limitStop", "limitReached; limit=actions; actions=2; max=2"]
    );
}

#[test]
fn every_order_the_core_lets_through_is_a_line() {
    let bench = Bench::new();
    let run = tests_orders::two_orders(&bench);
    for (account, qty) in [("acc-1", "1000"), ("acc-2", "500")] {
        let order = tests_orders::sell("ARBUSDT", qty);
        assert_eq!(tests_orders::admit(&bench, &run, account, &order), Ok(()));
    }
    let lines = events(&bench, &run);
    assert_eq!(signed(&lines).len(), 2);
    assert_eq!(signed(&lines).len(), actions_done(&bench, &run));
}

#[test]
fn every_withdrawal_the_core_lets_through_is_a_line_naming_its_wallet() {
    let bench = Bench::new();
    let run = tests_withdrawals::two_withdrawals(&bench);
    let names = [
        (tests_withdrawals::FIRST, "0.25", "w1"),
        (tests_withdrawals::SECOND, "0.5", "w2"),
    ];
    for (name, amount, id) in names {
        let spec = tests_withdrawals::spec(&bench, name, "ARBITRUM", amount, Some(id));
        assert_eq!(
            tests_withdrawals::admit(&bench, &run, "acc-1", &spec),
            Ok(())
        );
    }
    let all = events(&bench, &run);
    let lines = signed(&all);
    assert_eq!(lines.len(), actions_done(&bench, &run));
    let items = bench.book.items_of(&run);
    for (line, (name, ..)) in lines.iter().zip(names) {
        let item = items
            .iter()
            .find(|it| it.wallet_id.as_deref() == Some(bench.wallet(name).as_str()))
            .expect("the wallet's item");
        assert_eq!(line.item.as_deref(), Some(item.id.as_str()));
        assert_eq!(item.actions, 1);
    }
}
