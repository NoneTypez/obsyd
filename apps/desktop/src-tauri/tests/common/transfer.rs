//! The W07 bench shared by the transfer tests (ADR 0052) and the RN01b secret test (ADR 0078): a vault with one
//! funded wallet on a local chain that recovers the sender, ETH priced, the real sidecar wired to the run book,
//! and a stand-in sidecar from the real modules that asks the core to sign one wei more than its claim.

use std::sync::{Arc, Mutex};

use obsyd_core::commands::{
    CachedPricing, ChainKey, GenerateWallets, Looked, NODE_CALL_TIMEOUT, NewEvmNetwork,
    SEND_CALL_TIMEOUT, SidecarNode, TransferError, TransferRequest, VaultHandle, Watch,
    add_chain_with, generate_with, send_watched, send_with, watch_with,
};
use obsyd_core::db::{ActivityLog, PriceUpdate, Prices, RunStatus, Runs, iso_utc};
use obsyd_core::runs::{Pricing, RunBook, RunSigningHandler};
use obsyd_core::sidecar::{Sidecar, SidecarCommand, SidecarError, Tap};
use obsyd_core::vault::{Clock, SecretId, SystemClock};
use serde_json::Value;

use super::Scratch;
use super::chain::LocalChain;
use super::evm::opened_vault;
use super::node::{node_path, repository};

pub const RECIPIENT: &str = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";
pub const USDC: &str = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
pub const ETHER: u128 = 1_000_000_000_000_000_000;

pub struct Bench {
    pub vault: Arc<VaultHandle>,
    pub book: Arc<RunBook>,
    pub chain: LocalChain,
    pub wallet: String,
    pub address: String,
    pub secret: SecretId,
    _scratch: Scratch,
}

/// A vault with one funded wallet, ETH priced, and Ethereum (chain 1) served by the local chain as an own RPC.
pub fn bench() -> Bench {
    let scratch = Scratch::new();
    let vault = Arc::new(opened_vault(&scratch));
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let created = vault
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("makes");
    let wallet = created[0].clone();
    let secret = vault
        .call(|v| Ok(obsyd_core::db::Wallets::new(v.store_mut().database()).get(&wallet.id)))
        .0
        .expect("runs")
        .expect("reads")
        .secret_id;
    let chain = LocalChain::start(1);
    chain.fund(&wallet.address, 2 * ETHER);
    chain.fund_token(USDC, &wallet.address, 100_000_000);
    let database = vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let price = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "300012".to_owned(),
        usd_decimals: 2,
        change_24h_bp: None,
    };
    Prices::new(database)
        .write(&[price], &iso_utc(SystemClock.now_ms()))
        .expect("a price");
    Bench {
        vault,
        book: Arc::new(RunBook::default()),
        chain,
        wallet: wallet.id,
        address: wallet.address,
        secret,
        _scratch: scratch,
    }
}

/// What the application wires: `sign_request` of the sidecar reaches the run book with cached prices.
pub fn signing(bench: &Bench, pricing: Option<Arc<dyn Pricing>>) -> RunSigningHandler {
    let (vault, book) = (Arc::clone(&bench.vault), Arc::clone(&bench.book));
    RunSigningHandler::new(move |request| {
        let database = vault
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        let now = SystemClock.now_ms();
        match &pricing {
            Some(fixed) => book.sign(&database, fixed.as_ref(), &request, now),
            None => book.sign(
                &database,
                &CachedPricing::new(database.clone(), now),
                &request,
                now,
            ),
        }
    })
}

pub fn start(bench: &Bench, command: SidecarCommand) -> (Sidecar, Tap) {
    let tap: Tap = Arc::new(Mutex::new(Vec::new()));
    let sidecar = Sidecar::start_tapped(
        command,
        Arc::new(signing(bench, None)),
        Some(Arc::clone(&tap)),
    )
    .expect("the sidecar starts");
    (sidecar, tap)
}

pub fn node(
    sidecar: &Sidecar,
) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError> + '_> {
    SidecarNode(move |method: &str, params| {
        let wait = if method == "evm.send" {
            SEND_CALL_TIMEOUT
        } else {
            NODE_CALL_TIMEOUT
        };
        sidecar.call(method, params, wait)
    })
}

/// Ethereum's RPC is the local chain: an own network with chain id 1 lends its RPC to the default (N08).
pub fn serve_ethereum(bench: &Bench, sidecar: &Sidecar) {
    let network = NewEvmNetwork {
        label: "Local Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: bench.chain.url.clone(),
        symbol: "ETH".to_owned(),
    };
    add_chain_with(&bench.vault, &node(sidecar), network)
        .0
        .expect("the local chain answers chain id 1");
}

pub fn transfer(bench: &Bench, asset: &str, amount: &str) -> TransferRequest {
    TransferRequest {
        wallet_id: bench.wallet.clone(),
        network: "evm:1".to_owned(),
        asset: asset.to_owned(),
        to: RECIPIENT.to_owned(),
        amount: amount.to_owned(),
    }
}

pub fn send(
    bench: &Bench,
    sidecar: &Sidecar,
    request: &TransferRequest,
) -> Result<String, TransferError> {
    let now = || SystemClock.now_ms();
    send_with(&bench.vault, &bench.book, &node(sidecar), request, &now)
        .0
        .map(|sent| sent.hash)
}

/// `send`, keeping what the core asked to watch afterwards (W07b).
pub fn send_watching(
    bench: &Bench,
    sidecar: &Sidecar,
    request: &TransferRequest,
) -> (Result<String, TransferError>, Vec<Watch>) {
    let now = || SystemClock.now_ms();
    let watches = Mutex::new(Vec::new());
    let after = |watch: Watch| watches.lock().expect("watches").push(watch);
    let sent = send_watched(
        &bench.vault,
        &bench.book,
        &node(sidecar),
        request,
        &now,
        &after,
    )
    .0;
    let watches = watches.into_inner().expect("watches");
    (sent.map(|sent| sent.hash), watches)
}

/// Follows `watch` a few rounds without a pause, as the command's thread does.
pub fn watch(bench: &Bench, sidecar: &Sidecar, watch: &Watch) -> Looked {
    let database = bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let now = || SystemClock.now_ms();
    let pace = (3, std::time::Duration::ZERO);
    watch_with(&bench.book, &database, &node(sidecar), watch, pace, &now)
}

/// What the last run spent, as decimal text.
pub fn last_spent(bench: &Bench) -> String {
    let database = bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let runs = Runs::new(database);
    let id = runs.latest_id().expect("reads").expect("a run");
    let (raw, decimals) = runs.get(&id).expect("the run").spent_usd;
    obsyd_core::db::decimal::format_decimal(&raw, decimals).expect("digits")
}

pub fn last_run(bench: &Bench) -> (RunStatus, Vec<String>) {
    let database = bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let log = ActivityLog::new(database.clone())
        .recent(50)
        .expect("reads");
    assert!(log.iter().any(|entry| entry.action == "send"));
    let runs = Runs::new(database.clone());
    let id = runs.latest_id().expect("reads").expect("a run");
    let events = runs
        .events(&id)
        .expect("events")
        .into_iter()
        .map(|e| e.message)
        .collect();
    (runs.get(&id).expect("the run").status, events)
}

/// A stand-in sidecar from the real modules whose `sign_request` asks for one wei more than the claim.
pub fn tampering_sidecar() -> SidecarCommand {
    let source = repository().join("packages").join("sidecar").join("src");
    let script = format!(
        r#"
        import {{ pathToFileURL }} from "node:url";
        import {{ join }} from "node:path";
        const at = (name) => pathToFileURL(join({dir}, name)).href;
        const {{ Peer, LineSplitter, PROTOCOL_VERSION }} = await import(at("rpc.ts"));
        const {{ evmHandlers }} = await import(at("evm.ts"));
        const {{ evmSendHandlers }} = await import(at("evm-send.ts"));
        const toCore = (method, params, timeout) => {{
          if (method === "sign_request") params.tx.value = (BigInt(params.tx.value) + 1n).toString();
          return peer.request(method, params, timeout);
        }};
        const peer = new Peer((line) => process.stdout.write(line), {{
          ping: async () => ({{ protocol: PROTOCOL_VERSION, node: process.version, pid: process.pid }}),
          ...evmHandlers(),
          ...evmSendHandlers(toCore),
        }});
        const splitter = new LineSplitter();
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", (chunk) => {{ for (const line of splitter.push(chunk)) void peer.receive(line); }});
        process.stdin.on("end", () => process.exit(0));
        "#,
        dir = serde_json::to_string(&source).expect("a path")
    );
    SidecarCommand::new(
        node_path(),
        vec!["--input-type=module".into(), "-e".into(), script.into()],
    )
}
