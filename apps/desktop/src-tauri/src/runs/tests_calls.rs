//! Contract calls of a plugin (PL02, ADR 0082): signed only to a contract of the run's list, with the claimed value
//! counted into the spend; `transfer` and `approve` inside a call are judged as the token kinds are, and the other
//! asset moves are never signed in a call.

use super::testing::{Bench, RECIPIENT, SPENDER, TOKEN, claim, request};
use super::*;
use crate::signer::evm::tx::WireTx;

const OTHER: &str = "0x4444444444444444444444444444444444444444";
const CLAIM: &str = "0x4e71d92d";

fn allowed_run(bench: &mut Bench) -> String {
    let permit = bench.permit(&["native-ethereum"]);
    bench.approve(&permit)
}

/// A call of `to` with `data` and `value` wei from the Ethereum vector's wallet, its claim naming `to`.
fn call(bench: &Bench, run: &str, (to, data, value): (&str, &str, &str)) -> SignRequest {
    let base = request(bench, run, "native-ethereum");
    SignRequest {
        kind: TxKind::Call,
        tx: WireTx {
            to: to.to_owned(),
            data: data.to_owned(),
            value: value.to_owned(),
            ..base.tx
        },
        claim: claim(to, value, Some(to)),
        ..base
    }
}

fn word(selector: &str, address: &str) -> String {
    format!(
        "{selector}000000000000000000000000{}{}",
        &address[2..],
        "0".repeat(63) + "1"
    )
}

#[test]
fn a_call_of_a_listed_contract_is_signed_and_its_value_is_spent() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    bench
        .sign(&call(&bench, &run, (SPENDER, CLAIM, "0")))
        .expect("signs a call");
    let fee_only = bench.book.tally(&run).expect("active").spent().clone();
    bench
        .sign(&call(&bench, &run, (SPENDER, CLAIM, "100000000000000000")))
        .expect("signs a call with value");
    let spent = bench.book.tally(&run).expect("active").spent().clone();
    assert_eq!(fee_only.to_text(), "1.89");
    assert_eq!(spent.to_text(), "303.78", "two fees and 0.1 ETH at $3 000");
    let past_limit = call(&bench, &run, (SPENDER, CLAIM, "1000000000000000000"));
    assert_eq!(
        bench.sign(&past_limit).expect_err("over the limit"),
        RunError::Stopped(crate::limits::LimitHit::Spend),
        "one ETH more passes the $800 limit"
    );
    let events = crate::db::Runs::new(bench.database.clone())
        .events(&run)
        .expect("reads");
    assert!(
        events.iter().any(
            |event| event.message.starts_with("signed;") && event.message.contains("kind=call")
        )
    );
}

#[test]
fn a_call_of_an_address_off_the_contract_list_is_refused() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    for to in [OTHER, RECIPIENT] {
        let refused = bench.sign(&call(&bench, &run, (to, CLAIM, "0")));
        assert_eq!(
            refused.expect_err("refused"),
            RunError::NotAllowlisted,
            "{to}"
        );
    }
}

#[test]
fn a_call_that_is_not_its_claim_is_refused() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    let good = call(&bench, &run, (SPENDER, CLAIM, "5"));
    let cases = [
        SignRequest {
            claim: claim(SPENDER, "6", Some(SPENDER)),
            ..good.clone()
        },
        SignRequest {
            claim: claim(RECIPIENT, "5", Some(SPENDER)),
            ..good.clone()
        },
        SignRequest {
            claim: claim(SPENDER, "5", Some(TOKEN)),
            ..good.clone()
        },
        SignRequest {
            claim: claim(SPENDER, "5", None),
            ..good.clone()
        },
        call(&bench, &run, (SPENDER, "0x", "5")),
        call(&bench, &run, (SPENDER, "0x4e71d9", "5")),
    ];
    for case in cases {
        assert_eq!(
            bench.sign(&case).expect_err("refused"),
            RunError::ClaimMismatch
        );
    }
    assert_eq!(bench.book.tally(&run).expect("active").actions(), 0);
}

#[test]
fn a_transfer_or_approve_inside_a_call_needs_its_recipient_or_spender_on_the_list() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    let transfer = |to: &str| call(&bench, &run, (TOKEN, &word("0xa9059cbb", to), "0"));
    let approve = |to: &str| call(&bench, &run, (TOKEN, &word("0x095ea7b3", to), "0"));
    bench
        .sign(&transfer(RECIPIENT))
        .expect("a listed recipient");
    bench.sign(&approve(SPENDER)).expect("a listed spender");
    assert_eq!(
        bench.sign(&transfer(OTHER)).expect_err("refused"),
        RunError::NotAllowlisted
    );
    assert_eq!(
        bench.sign(&approve(OTHER)).expect_err("refused"),
        RunError::NotAllowlisted
    );
    let longer = format!("{}00", word("0xa9059cbb", OTHER));
    let padded = call(&bench, &run, (TOKEN, &longer, "0"));
    assert_eq!(
        bench.sign(&padded).expect_err("refused"),
        RunError::ClaimMismatch
    );
}

#[test]
fn every_other_asset_move_is_never_signed_in_a_call() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    for selector in calls::ASSET_MOVES {
        let hex: String = selector.iter().map(|byte| format!("{byte:02x}")).collect();
        let data = word(&format!("0x{hex}"), RECIPIENT);
        let refused = bench.sign(&call(&bench, &run, (TOKEN, &data, "0")));
        assert_eq!(
            refused.expect_err("refused"),
            RunError::ClaimMismatch,
            "{hex}"
        );
    }
    assert_eq!(bench.book.tally(&run).expect("active").actions(), 0);
}
