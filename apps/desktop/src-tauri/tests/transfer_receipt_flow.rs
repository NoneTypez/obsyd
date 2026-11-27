//! W07b (ADR 0079) end to end: the real sidecar sends a transfer the core signed, on a local chain that answers
//! receipts with the gas used and its price. Criterion 1: after the receipt the run has spent exactly
//! `gasUsed × effectiveGasPrice × price` (in place of the worst case `gas × maxFeePerGas`), for the native coin and
//! a token. Criterion 2: a sending the chain took without answering is not written failed: taken, the run is done
//! with the core's hash; held without a receipt, it stays running until mined; replaced by another transaction of
//! the sender, it fails as dropped.

mod common;

use common::chain::Sending;
use common::node::dev_sidecar;
use common::transfer::{
    bench, last_run, last_spent, send_watching, serve_ethereum, start, transfer, watch,
};
use obsyd_core::commands::{Looked, TransferError};
use obsyd_core::db::RunStatus;

/// ETH at $3 000.12; the chain charges `min(maxFee, 1 gwei base + 1 gwei tip)` = 2 gwei a gas.
const PAID_NATIVE: &str = "0.12600504"; // 21 000 × 2 gwei = 0.000042 ETH
const PAID_TOKEN: &str = "0.3600144"; // 60 000 × 2 gwei = 0.00012 ETH

#[test]
fn the_receipt_counts_exactly_the_fee_the_chain_took() {
    for (asset, amount, paid) in [("ETH", "0.40", PAID_NATIVE), ("USDC", "12.5", PAID_TOKEN)] {
        let bench = bench();
        let (sidecar, _tap) = start(&bench, dev_sidecar());
        serve_ethereum(&bench, &sidecar);
        let (sent, watches) = send_watching(&bench, &sidecar, &transfer(&bench, asset, amount));
        let hash = sent.expect("sends");
        let worst = last_spent(&bench);
        assert_ne!(
            worst, paid,
            "{asset}: the signature counts the worst case first"
        );
        assert_eq!(watch(&bench, &sidecar, &watches[0]), Looked::Mined);
        assert_eq!(last_spent(&bench), paid, "{asset}");
        let (status, events) = last_run(&bench);
        assert_eq!(status, RunStatus::Done);
        assert_eq!(
            events.last(),
            Some(&format!("confirmed; hash={hash}; fee={paid}")),
            "{asset}"
        );
        let taken = bench.chain.taken();
        let wei = taken[0].gas_used * taken[0].gas_price;
        assert_eq!(
            wei,
            if asset == "ETH" {
                42_000_000_000_000
            } else {
                120_000_000_000_000
            }
        );
    }
}

#[test]
fn a_sending_the_chain_took_without_an_answer_is_done_with_the_core_s_hash() {
    let bench = bench();
    let (sidecar, _tap) = start(&bench, dev_sidecar());
    serve_ethereum(&bench, &sidecar);
    bench.chain.set_sending(Sending::TakeSilently);
    let (sent, watches) = send_watching(&bench, &sidecar, &transfer(&bench, "ETH", "0.40"));
    let taken = bench.chain.taken();
    assert_eq!(taken.len(), 1, "the chain took it");
    assert_eq!(sent, Ok(taken[0].hash.clone()), "the window shows it sent");
    assert!(watches.is_empty());
    let (status, events) = last_run(&bench);
    assert_eq!(status, RunStatus::Done, "{events:?}");
    assert!(
        !events.iter().any(|line| line.starts_with("failed")),
        "{events:?}"
    );
    assert_eq!(last_spent(&bench), PAID_NATIVE);
}

#[test]
fn a_sending_held_without_an_answer_stays_running_until_it_is_mined() {
    let bench = bench();
    let (sidecar, _tap) = start(&bench, dev_sidecar());
    serve_ethereum(&bench, &sidecar);
    bench.chain.set_sending(Sending::HoldSilently);
    let (sent, watches) = send_watching(&bench, &sidecar, &transfer(&bench, "ETH", "0.40"));
    assert_eq!(sent, Err(TransferError::NetworkUnavailable));
    assert_eq!(
        last_run(&bench).0,
        RunStatus::Running,
        "not failed: the network may take it"
    );
    assert_eq!(watch(&bench, &sidecar, &watches[0]), Looked::Unknown);
    assert_eq!(last_run(&bench).0, RunStatus::Running);
    bench.chain.mine(1);
    assert_eq!(watch(&bench, &sidecar, &watches[0]), Looked::Mined);
    let (status, events) = last_run(&bench);
    assert_eq!(status, RunStatus::Done);
    assert!(
        events
            .last()
            .is_some_and(|line| line.starts_with("confirmed; hash="))
    );
    assert_eq!(last_spent(&bench), PAID_NATIVE);
}

#[test]
fn a_held_sending_another_transaction_replaced_fails_as_dropped() {
    let bench = bench();
    let (sidecar, _tap) = start(&bench, dev_sidecar());
    serve_ethereum(&bench, &sidecar);
    bench.chain.set_sending(Sending::HoldSilently);
    let (_, watches) = send_watching(&bench, &sidecar, &transfer(&bench, "ETH", "0.40"));
    bench.chain.bump_nonce(&bench.address);
    assert_eq!(watch(&bench, &sidecar, &watches[0]), Looked::Dropped);
    let (status, events) = last_run(&bench);
    assert_eq!(status, RunStatus::Failed);
    assert!(
        events
            .last()
            .is_some_and(|line| line.starts_with("failed; reason=dropped"))
    );
}
