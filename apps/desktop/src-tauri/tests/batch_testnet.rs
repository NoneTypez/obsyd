//! B01 (ADR 0067) on a public test network, by hand: the run of a batch of deposits signs exactly the transfers it
//! allowed, a cancel stops it after the first one, and the resume (a new run for what is left) sends the second. No
//! exchange takes deposits on a test network, so the wallet's own address stands as its deposit address and the coins
//! come back to it; only the gas is spent. Never in `pnpm check`.
//!
//! `OBSYD_TESTNET_RPC` is the RPC of the test network, `OBSYD_TESTNET_KEY` a funded test-network key (env only):
//! `cargo test -p obsyd-core --test batch_testnet -- --ignored --nocapture`.

mod common;

use std::sync::Arc;
use std::time::Duration;

use common::Scratch;
use common::evm::opened_vault;
use common::node::dev_sidecar;
use obsyd_core::commands::{
    BatchNode, BatchOutcome as Outcome, NODE_CALL_TIMEOUT, NewEvmNetwork, RunRef, SidecarBatch,
    SidecarNode, TransferCall, VaultHandle, add_chain_with, batch_timeout, import_evm_lines_with,
};
use obsyd_core::db::{
    AddressSource, Binding, Database, DepositAddresses, DepositRow, ExchangeKind, Exchanges,
    NewAddress, NewExchangeAccount,
};
use obsyd_core::limits::{LimitInput, Usd};
use obsyd_core::runs::{PermittedTransfer, Pricing, RunBook, RunSigningHandler, TransferAsset};
use obsyd_core::sidecar::{Sidecar, SidecarError};
use obsyd_core::vault::{Clock, SystemClock};
use serde_json::Value;

fn now() -> u64 {
    SystemClock.now_ms()
}

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

/// A test-network coin has no market price; the run values its fee at $1 in this test only.
struct TestnetPricing;
impl Pricing for TestnetPricing {
    fn native_usd(&self, _: &str) -> Option<Usd> {
        Usd::parse("1")
    }
}

/// The wallet's own address bound as its deposit address on a Binance account, read back as the batch reads it.
fn own_row(database: &Database, wallet: &str, address: &str, network: &str) -> DepositRow {
    let account = Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: "binance".to_owned(),
            kind: ExchangeKind::Main,
            parent_id: None,
            label: "Main account".to_owned(),
            external_id: None,
            secret_id: None,
            permissions: "read,spot,withdraw".to_owned(),
        })
        .expect("an account");
    let binding = Binding {
        wallet_id: wallet.to_owned(),
        account_id: account,
        network: network.to_owned(),
    };
    let own = NewAddress {
        address: address.to_owned(),
        memo: None,
        source: AddressSource::Manual,
    };
    let addresses = DepositAddresses::new(database.clone());
    addresses.set(&binding, &own).expect("an address");
    addresses
        .list("binance")
        .expect("rows")
        .into_iter()
        .find(|row| row.wallet_id == wallet)
        .expect("the row")
}

fn transfer(row: &DepositRow, wei: &str) -> PermittedTransfer {
    let asset = TransferAsset {
        contract: None,
        amount: wei.to_owned(),
        value_usd: Usd::zero(),
    };
    PermittedTransfer::to_deposit(row, asset).expect("a permitted transfer")
}

/// Waits for the receipt of `hash` (a test network confirms in seconds to a minute).
fn confirmed(node: &impl BatchNode, rpc: &str, hash: &str) {
    for _ in 0..60 {
        match node.receipt(rpc, hash).expect("the node answers").0 {
            Outcome::Confirmed => return,
            Outcome::Failed => panic!("{hash} failed on chain"),
            Outcome::Pending => std::thread::sleep(Duration::from_secs(3)),
        }
    }
    panic!("{hash} was not confirmed in three minutes");
}

#[test]
#[ignore = "public test network and a funded test key, by hand"]
fn a_batch_run_on_a_public_test_network_stops_on_cancel_and_resumes_with_what_is_left() {
    let rpc = std::env::var("OBSYD_TESTNET_RPC").expect("OBSYD_TESTNET_RPC");
    let key = std::env::var("OBSYD_TESTNET_KEY").expect("OBSYD_TESTNET_KEY");
    let scratch = Scratch::new();
    let vault = Arc::new(opened_vault(&scratch));
    let report = vault
        .call(|v| Ok(import_evm_lines_with(v, &[key.as_str()])))
        .0
        .expect("runs")
        .expect("imports");
    let wallet = report.accepted[0].clone();
    let runs = Arc::new(RunBook::default());
    let (signing_vault, signing_runs) = (Arc::clone(&vault), Arc::clone(&runs));
    let signing = RunSigningHandler::new(move |request| {
        let database = database(&signing_vault);
        signing_runs.sign(&database, &TestnetPricing, &request, now())
    });
    let sidecar = Sidecar::start(dev_sidecar(), Arc::new(signing)).expect("the sidecar starts");
    let chain_id = sidecar
        .call(
            "evm.chainId",
            serde_json::json!({ "rpcUrl": rpc }),
            NODE_CALL_TIMEOUT,
        )
        .expect("answers")["chainId"]
        .as_u64()
        .expect("a chain id");
    let network = format!("evm:{chain_id}");
    let added = NewEvmNetwork {
        label: "Test network".to_owned(),
        chain_id,
        rpc_url: rpc.clone(),
        symbol: "ETH".to_owned(),
    };
    let chains =
        SidecarNode(|method: &str, params| sidecar.call(method, params, NODE_CALL_TIMEOUT));
    add_chain_with(&vault, &chains, added).0.expect("adds");
    let database = database(&vault);
    let row = own_row(&database, &wallet.id, &wallet.address, &network);
    let limits = LimitInput {
        max_usd: Some("1".to_owned()),
        max_actions: Some(2),
        hours: Some(1),
    };
    let ask = |method: &str, params: Value| -> Result<Value, SidecarError> {
        sidecar.call(method, params, batch_timeout(method))
    };
    let node = SidecarBatch::new(ask, None);
    let call = |wei: &str| TransferCall {
        rpc_url: rpc.clone(),
        from: wallet.address.clone(),
        recipient: wallet.address.clone(),
        amount: wei.to_owned(),
        contract: None,
    };
    let allow = |transfers: Vec<PermittedTransfer>| {
        vault
            .call(|v| Ok(runs.approve_transfers(v, &database, transfers, &limits, now())))
            .0
            .expect("runs")
            .expect("allows")
    };
    let at = |run: &str| RunRef {
        run_id: run.to_owned(),
        wallet_id: wallet.id.clone(),
        network: network.clone(),
    };

    // The batch: two transfers in one run. The first goes; then the person cancels.
    let run = allow(vec![transfer(&row, "1"), transfer(&row, "2")]);
    let first = node
        .send(&call("1"), &at(&run))
        .expect("the first is signed and sent");
    confirmed(&node, &rpc, &first);
    assert!(runs.cancel(&database, &run, now()), "the run was going");
    assert!(
        node.send(&call("2"), &at(&run)).is_err(),
        "a cancelled run signs nothing more"
    );

    // The resume: a new run for what is left, and only that.
    let resumed = allow(vec![transfer(&row, "2")]);
    assert!(
        node.send(&call("3"), &at(&resumed)).is_err(),
        "an amount the person did not allow is refused"
    );
    let second = node
        .send(&call("2"), &at(&resumed))
        .expect("the rest is sent");
    confirmed(&node, &rpc, &second);
    runs.finish_batch(&database, &resumed, true, now());
    println!("batch on chain {chain_id}: {first}, cancelled, resumed: {second}");
}
