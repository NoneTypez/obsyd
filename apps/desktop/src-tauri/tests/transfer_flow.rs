//! W07 (ADR 0052) end to end: the real sidecar builds and sends a transfer that the core signs in a run of one
//! action, on a local chain that recovers the sender from the signature. Criterion 1: the transfer passes (the native
//! coin and a token) and the private key appears nowhere in the sidecar's traffic, its stderr, the chain's requests,
//! the answers or the logs. Criterion 2: a sidecar that changes the value it asked for is refused by the core, and the
//! chain receives nothing. The ignored test sends on a public test network by hand.

mod common;

use std::sync::{Arc, Mutex};

use common::chain::GWEI;
use common::evm::PASSWORD;
use common::node::dev_sidecar;
use common::transfer::{
    ETHER, RECIPIENT, USDC, bench, last_run, node, send, serve_ethereum, signing, start,
    tampering_sidecar, transfer,
};
use obsyd_core::commands::{
    NODE_CALL_TIMEOUT, NewEvmNetwork, TransferError, TransferRequest, add_chain_with,
    import_evm_lines_with,
};
use obsyd_core::db::RunStatus;
use obsyd_core::limits::Usd;
use obsyd_core::runs::Pricing;
use obsyd_core::sidecar::{Sidecar, Tap};
use obsyd_core::vault::PasswordInput;

#[test]
fn a_transfer_on_the_local_chain_passes_and_the_key_never_leaves_the_core() {
    let bench = bench();
    let (sidecar, tap) = start(&bench, dev_sidecar());
    serve_ethereum(&bench, &sidecar);
    let hash = send(&bench, &sidecar, &transfer(&bench, "ETH", "0.40")).expect("sends");
    let taken = bench.chain.taken();
    assert_eq!(taken.len(), 1);
    assert_eq!(taken[0].hash, hash);
    assert_eq!(
        taken[0].from,
        bench.address.to_ascii_lowercase(),
        "the chain recovered the wallet as the signer"
    );
    assert_eq!(bench.chain.balance(RECIPIENT), 4 * ETHER / 10);
    let fee = 21_000 * 2 * GWEI;
    assert_eq!(
        bench.chain.balance(&bench.address),
        2 * ETHER - 4 * ETHER / 10 - fee
    );
    let (status, events) = last_run(&bench);
    assert_eq!(status, RunStatus::Done);
    assert_eq!(events.last(), Some(&format!("sent; hash={hash}")));

    let revealed = bench
        .vault
        .call(|v| v.reveal(bench.secret, &PasswordInput::new(PASSWORD.to_owned())))
        .0
        .expect("reveals");
    let key = revealed.value.expose();
    let lower: String = key.iter().map(|b| format!("{b:02x}")).collect();
    let traffic = String::from_utf8_lossy(&tap.lock().expect("tap")).into_owned();
    assert!(
        traffic.contains("sign_request") && traffic.contains("evm.send"),
        "the tap saw the signing"
    );
    let mut seen = vec![
        traffic.to_lowercase(),
        sidecar.stderr_tail().join("\n").to_lowercase(),
    ];
    seen.extend(bench.chain.with(|state| state.requests.clone()));
    seen.push(format!("{:?}", last_run(&bench)).to_lowercase());
    for text in &seen {
        assert!(!text.contains(&lower), "the key left the core");
    }
    assert!(
        !common::contains(&tap.lock().expect("tap"), key),
        "the raw key is in the traffic"
    );
}

#[test]
fn a_token_transfer_on_the_local_chain_moves_the_token() {
    let bench = bench();
    let (sidecar, _) = start(&bench, dev_sidecar());
    serve_ethereum(&bench, &sidecar);
    send(&bench, &sidecar, &transfer(&bench, "USDC", "25.5")).expect("sends");
    assert_eq!(bench.chain.token_balance(USDC, RECIPIENT), 25_500_000);
    assert_eq!(bench.chain.token_balance(USDC, &bench.address), 74_500_000);
    assert_eq!(
        bench.chain.balance(RECIPIENT),
        0,
        "no ether went to the recipient"
    );
}

#[test]
fn a_sidecar_that_changes_the_value_is_refused_and_the_chain_gets_nothing() {
    let bench = bench();
    let (sidecar, tap) = start(&bench, tampering_sidecar());
    serve_ethereum(&bench, &sidecar);
    let result = send(&bench, &sidecar, &transfer(&bench, "ETH", "0.40"));
    assert_eq!(result, Err(TransferError::Refused));
    assert!(String::from_utf8_lossy(&tap.lock().expect("tap")).contains("sign_request"));
    assert!(
        !bench
            .chain
            .methods()
            .contains(&"eth_sendRawTransaction".to_owned())
    );
    assert!(bench.chain.taken().is_empty());
    let (status, events) = last_run(&bench);
    assert_eq!(status, RunStatus::Failed);
    assert!(
        events.contains(&"refused; reason=claim".to_owned()),
        "{events:?}"
    );
}

/// A test-network coin has no market price; the run values its fee at $1 in this test only.
struct TestnetPricing;
impl Pricing for TestnetPricing {
    fn native_usd(&self, _: &str) -> Option<Usd> {
        Usd::parse("1")
    }
}

/// By hand, never in `pnpm check`: a real transfer of 1 wei to the sender itself on a public test network.
/// `OBSYD_TESTNET_RPC` is the RPC of the test network, `OBSYD_TESTNET_KEY` a funded test-network key (env only).
#[test]
#[ignore = "public test network and a funded test key, by hand"]
fn a_transfer_on_a_public_test_network() {
    let rpc = std::env::var("OBSYD_TESTNET_RPC").expect("OBSYD_TESTNET_RPC");
    let key = std::env::var("OBSYD_TESTNET_KEY").expect("OBSYD_TESTNET_KEY");
    let mut bench = bench();
    let report = bench
        .vault
        .call(|v| Ok(import_evm_lines_with(v, &[key.as_str()])))
        .0
        .expect("runs")
        .expect("imports");
    bench.wallet = report.accepted[0].id.clone();
    let tap: Tap = Arc::new(Mutex::new(Vec::new()));
    let sidecar = Sidecar::start_tapped(
        dev_sidecar(),
        Arc::new(signing(&bench, Some(Arc::new(TestnetPricing)))),
        Some(tap),
    )
    .expect("starts");
    let chain_id = sidecar
        .call(
            "evm.chainId",
            serde_json::json!({ "rpcUrl": rpc }),
            NODE_CALL_TIMEOUT,
        )
        .expect("answers")["chainId"]
        .as_u64()
        .expect("a chain id");
    let network = NewEvmNetwork {
        label: "Test network".to_owned(),
        chain_id,
        rpc_url: rpc,
        symbol: "ETH".to_owned(),
    };
    add_chain_with(&bench.vault, &node(&sidecar), network)
        .0
        .expect("adds");
    let request = TransferRequest {
        network: format!("evm:{chain_id}"),
        to: report.accepted[0].address.clone(),
        ..transfer(&bench, "ETH", "0.000000000000000001")
    };
    let hash = send(&bench, &sidecar, &request).expect("sends");
    println!("sent {hash} on chain {chain_id}");
}
