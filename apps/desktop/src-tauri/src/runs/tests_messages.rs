//! Message signatures of a plugin's run (PL07): the core signs an EIP-191 text with the key of the target in flight —
//! never a wallet the request names — as one action of the run that costs nothing; the run's pause, stop and limit
//! of actions refuse it like a transaction. The log line names the kind and the cost, never the text or signature.

use super::testing::{Bench, NAMES};
use super::*;
use crate::db::Runs;
use crate::limits::LimitInput;
use crate::signer::evm::message::Message;

/// The text of the `ascii` vector of `message_vectors.json` and viem's signature with the key of `native-ethereum`
/// (both are the repeated byte `11`).
const TEXT: &str = "hello";
const SIGNATURE: &str = "0x9208d5f86a1f5d9c1908dbb42969925675ceb388616fc5b186c248e4967a03e02e9d28a1adcb8cce60ebcef9756dee20522a2987afea3055f4edd8380d425f891b";

fn started_with(bench: &mut Bench, limits: LimitInput) -> (String, String) {
    let mut permit = bench.permit(&NAMES[..1]);
    permit.limits = limits;
    let run = bench.approve(&permit);
    let id = bench.book.items_of(&run)[0].id.clone();
    let now = bench.now();
    bench
        .book
        .start_item(&bench.database, (&run, &id), &Word::of("check"), now)
        .expect("starts");
    (run, id)
}

fn started(bench: &mut Bench) -> (String, String) {
    started_with(bench, LimitInput::defaults())
}

fn sign(bench: &Bench, (run, item): (&str, &str), text: &str) -> Result<String, RunError> {
    let message = Message::parse(text).expect("a message");
    bench
        .book
        .sign_message(&bench.database, (run, item), &message, bench.now())
}

fn messages(bench: &Bench, run: &str) -> Vec<String> {
    Runs::new(bench.database.clone())
        .events(run)
        .expect("reads")
        .into_iter()
        .map(|event| event.message)
        .collect()
}

#[test]
fn the_target_s_key_signs_the_text_as_viem_does() {
    let mut bench = Bench::new();
    let (run, item) = started(&mut bench);
    let signature = sign(&bench, (&run, &item), TEXT).expect("signs");
    assert_eq!(signature, SIGNATURE);
}

#[test]
fn a_message_is_one_action_that_costs_nothing() {
    let mut bench = Bench::new();
    let (run, item) = started(&mut bench);
    sign(&bench, (&run, &item), TEXT).expect("signs");
    let tally = bench.book.tally(&run).expect("a tally");
    assert_eq!(tally.actions(), 1);
    assert!(tally.spent().is_zero());
    assert_eq!(bench.book.items_of(&run)[0].actions, 1);
}

#[test]
fn the_line_names_the_kind_and_the_cost_only() {
    let mut bench = Bench::new();
    let (run, item) = started(&mut bench);
    sign(&bench, (&run, &item), TEXT).expect("signs");
    let lines = messages(&bench, &run);
    let line = lines
        .iter()
        .find(|line| line.starts_with("signed"))
        .expect("a signed line");
    assert_eq!(line, "signed; kind=message; cost=0");
    for line in &lines {
        assert!(!line.contains(TEXT) && !line.contains(&SIGNATURE[2..20]));
    }
}

#[test]
fn a_target_that_is_not_in_flight_signs_nothing() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..1]));
    let item = bench.book.items_of(&run)[0].id.clone();
    assert_eq!(sign(&bench, (&run, &item), TEXT), Err(RunError::ItemState));
    assert_eq!(
        sign(&bench, (&run, "nothing"), TEXT),
        Err(RunError::UnknownItem)
    );
    assert_eq!(
        sign(&bench, ("no-run", &item), TEXT),
        Err(RunError::UnknownRun)
    );
}

#[test]
fn a_paused_or_stopped_run_signs_nothing() {
    let mut bench = Bench::new();
    let (run, item) = started(&mut bench);
    bench
        .book
        .pause(&bench.database, &run, bench.now())
        .expect("pauses");
    assert_eq!(sign(&bench, (&run, &item), TEXT), Err(RunError::Paused));
    bench
        .book
        .resume(&bench.database, &run, bench.now())
        .expect("resumes");
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));
    assert!(sign(&bench, (&run, &item), TEXT).is_err());
}

#[test]
fn the_limit_of_actions_stops_the_run() {
    let mut bench = Bench::new();
    let limits = LimitInput {
        max_actions: Some(1),
        ..LimitInput::defaults()
    };
    let (run, item) = started_with(&mut bench, limits);
    sign(&bench, (&run, &item), TEXT).expect("the one action");
    assert!(!bench.book.is_active(&run));
    assert!(sign(&bench, (&run, &item), TEXT).is_err());
}
