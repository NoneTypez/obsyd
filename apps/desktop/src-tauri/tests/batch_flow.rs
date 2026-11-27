//! B01 (ADR 0067) end to end: a batch of deposits through the real sidecar on a local chain that recovers the sender
//! of every transaction from its signature. Criterion 2: a wallet without its own deposit address is left out and
//! nothing reaches any address but each wallet's own. Criterion 1: a cancel stops the queue after the first transfer
//! and a resume sends exactly the two that were left; the receipts confirm all three.

mod common;

use std::sync::{Arc, Mutex};

use common::Scratch;
use common::chain::LocalChain;
use common::evm::opened_vault;
use common::node::dev_sidecar;
use obsyd_core::commands::{
    BatchBook, BatchLimits, BatchOpStatus, BatchPhase, BatchRequest, BatchRunner, BatchSkipReason,
    BatchState, CachedPricing, ChainKey, GenerateWallets, NODE_CALL_TIMEOUT, NewEvmNetwork,
    SidecarBatch, SidecarNode, TransferDirection, VaultHandle, add_chain_with, batch_timeout,
    cancel_batch_with, generate_with, preview_batch_with, resume_batch_with, start_batch_with,
};
use obsyd_core::db::{
    AddressSource, BalanceUpdate, Balances, Binding, Database, DepositAddresses, ExchangeKind,
    Exchanges, ItemStatus, NewAddress, NewExchangeAccount, PriceUpdate, Prices, RunStatus, Runs,
    iso_utc,
};
use obsyd_core::runs::{RunBook, RunSigningHandler};
use obsyd_core::sidecar::{Sidecar, SidecarError};
use obsyd_core::vault::{Clock, SystemClock};
use serde_json::Value;

const ETHER: u128 = 1_000_000_000_000_000_000;
/// The deposit addresses of the first three wallets (EIP-55 examples of the standard).
const OWN: [&str; 3] = [
    "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
    "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
];

fn now() -> u64 {
    SystemClock.now_ms()
}

struct Bench {
    vault: Arc<VaultHandle>,
    runs: Arc<RunBook>,
    batches: BatchBook,
    chain: LocalChain,
    wallets: Vec<String>,
    _scratch: Scratch,
}

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

/// Four funded wallets, the first three with their own deposit address on Binance; ETH at $3 000.
fn bench() -> Bench {
    let scratch = Scratch::new();
    let vault = Arc::new(opened_vault(&scratch));
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 4,
    };
    let created = vault
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("makes");
    let chain = LocalChain::start(1);
    let database = database(&vault);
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
    let balances: Vec<BalanceUpdate> = created
        .iter()
        .map(|wallet| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: "evm:1".to_owned(),
            asset: "ETH".to_owned(),
            amount_raw: (2 * ETHER).to_string(),
            decimals: 18,
            keep_zero: true,
        })
        .collect();
    Balances::new(database.clone())
        .write(&balances, &iso_utc(now()))
        .expect("balances");
    for wallet in &created {
        chain.fund(&wallet.address, 2 * ETHER);
    }
    for (wallet, address) in created.iter().zip(OWN) {
        let binding = Binding {
            wallet_id: wallet.id.clone(),
            account_id: account.clone(),
            network: "evm:1".to_owned(),
        };
        let address = NewAddress {
            address: address.to_owned(),
            memo: None,
            source: AddressSource::Manual,
        };
        DepositAddresses::new(database.clone())
            .set(&binding, &address)
            .expect("an address");
    }
    let price = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "3000".to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    Prices::new(database)
        .write(&[price], &iso_utc(now()))
        .expect("a price");
    Bench {
        vault,
        runs: Arc::new(RunBook::default()),
        batches: BatchBook::default(),
        chain,
        wallets: created.into_iter().map(|wallet| wallet.id).collect(),
        _scratch: scratch,
    }
}

/// What the application wires: the sidecar's `sign_request` reaches the run book with cached prices.
fn sidecar(bench: &Bench) -> Sidecar {
    let (vault, runs) = (Arc::clone(&bench.vault), Arc::clone(&bench.runs));
    let signing = RunSigningHandler::new(move |request| {
        let database = database(&vault);
        let pricing = CachedPricing::new(database.clone(), now());
        runs.sign(&database, &pricing, &request, now())
    });
    let sidecar = Sidecar::start(dev_sidecar(), Arc::new(signing)).expect("the sidecar starts");
    let network = NewEvmNetwork {
        label: "Local Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: bench.chain.url.clone(),
        symbol: "ETH".to_owned(),
    };
    let node = SidecarNode(|method: &str, params| sidecar.call(method, params, NODE_CALL_TIMEOUT));
    add_chain_with(&bench.vault, &node, network)
        .0
        .expect("the local chain answers chain id 1");
    sidecar
}

fn request(bench: &Bench) -> BatchRequest {
    BatchRequest {
        direction: TransferDirection::Deposit,
        exchange: "binance".to_owned(),
        wallet_ids: Some(bench.wallets.clone()),
        account_id: None,
        token: "ETH@evm:1".to_owned(),
        amount: "0.1".to_owned(),
        roll: 1,
        limits: BatchLimits {
            max_usd: "5000".to_owned(),
            max_operations: 20,
        },
    }
}

#[test]
fn a_batch_of_deposits_pays_only_own_addresses_and_resumes_exactly_where_it_was_cancelled() {
    let bench = bench();
    let sidecar = sidecar(&bench);
    let ask = |method: &str, params: Value| -> Result<Value, SidecarError> {
        sidecar.call(method, params, batch_timeout(method))
    };
    let node = SidecarBatch::new(ask, None);
    let preview = preview_batch_with(&bench.vault, &node, &request(&bench), now())
        .0
        .expect("a preview");
    assert_eq!(preview.ops.len(), 3);
    assert_eq!(preview.skipped[0].reason, BatchSkipReason::NoAddress);
    let cancelled = Mutex::new(false);
    let progress = |state: &BatchState| {
        let mut done = cancelled.lock().expect("flag");
        if !*done && state.ops[0].status == BatchOpStatus::Sent {
            *done = true;
            cancel_batch_with(&bench.batches).expect("a queue runs");
        }
    };
    let runner = BatchRunner {
        vault: &bench.vault,
        runs: &bench.runs,
        node: &node,
        batches: &bench.batches,
        now: &now,
        progress: &progress,
        confirm_rounds: 2,
        pause: std::time::Duration::from_millis(50),
    };
    let state = start_batch_with(&runner, &request(&bench), 3)
        .0
        .expect("runs");
    assert_eq!(state.phase, BatchPhase::Cancelled);
    assert_eq!(bench.chain.with(|chain| chain.taken.len()), 1);
    let state = resume_batch_with(&runner, 2).0.expect("resumes");
    assert_eq!(state.phase, BatchPhase::Done);
    let statuses: Vec<BatchOpStatus> = state.ops.iter().map(|op| op.status).collect();
    assert_eq!(statuses, vec![BatchOpStatus::Confirmed; 3]);
    assert_eq!(bench.chain.with(|chain| chain.taken.len()), 3);
    for address in OWN {
        assert_eq!(bench.chain.balance(address), ETHER / 10, "{address}");
    }
    runs_say_what_happened(&bench);
}

/// RN01b: the cancelled run has one target done and two not started; the resume is a new run linked to it whose
/// two targets are done; every transfer is `signed`, `sent` and `confirmed` in the log of its own run.
fn runs_say_what_happened(bench: &Bench) {
    let runs = Runs::new(database(&bench.vault));
    let resumed = runs.latest_id().expect("reads").expect("a run");
    let first = runs
        .get(&resumed)
        .expect("the run")
        .retry_of
        .expect("linked");
    let statuses = |run: &str| -> Vec<ItemStatus> {
        runs.items(run)
            .expect("items")
            .into_iter()
            .map(|it| it.status)
            .collect()
    };
    assert_eq!(
        runs.get(&first).expect("the run").status,
        RunStatus::Stopped
    );
    assert_eq!(
        statuses(&first),
        vec![ItemStatus::Done, ItemStatus::Stopped, ItemStatus::Stopped]
    );
    assert_eq!(runs.get(&resumed).expect("the run").status, RunStatus::Done);
    assert_eq!(statuses(&resumed), vec![ItemStatus::Done, ItemStatus::Done]);
    for (run, transfers) in [(&first, 1), (&resumed, 2)] {
        let messages: Vec<String> = runs
            .events(run)
            .expect("events")
            .into_iter()
            .map(|e| e.message)
            .collect();
        for key in ["signed;", "sent; hash=0x", "confirmed; hash=0x"] {
            let count = messages.iter().filter(|m| m.starts_with(key)).count();
            assert_eq!(count, transfers, "{key} in {messages:?}");
        }
        // W07b: each transfer counts its $300 and the gas its receipt paid, 21 000 × 2 gwei at $3 000.
        let (raw, decimals) = runs.get(run).expect("the run").spent_usd;
        let spent = obsyd_core::db::decimal::format_decimal(&raw, decimals).expect("digits");
        let expected = if transfers == 1 { "300.126" } else { "600.252" };
        assert_eq!(spent, expected, "{messages:?}");
    }
}
