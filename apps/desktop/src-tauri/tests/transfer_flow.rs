//! W07 (ADR 0052) end to end: the real sidecar builds and sends a transfer that the core signs in a run of one
//! action, on a local chain that recovers the sender from the signature. Criterion 1: the transfer passes (the native
//! coin and a token) and the private key appears nowhere in the sidecar's traffic, its stderr, the chain's requests,
//! the answers or the logs. Criterion 2: a sidecar that changes the value it asked for is refused by the core, and the
//! chain receives nothing. The ignored test sends on a public test network by hand.

mod common;

use std::sync::{Arc, Mutex};

use common::Scratch;
use common::chain::{GWEI, LocalChain};
use common::evm::{PASSWORD, opened_vault};
use common::node::{dev_sidecar, node_path, repository};
use obsyd_core::commands::{
    CachedPricing, ChainKey, GenerateWallets, NODE_CALL_TIMEOUT, NewEvmNetwork, SEND_CALL_TIMEOUT,
    SidecarNode, TransferError, TransferRequest, VaultHandle, add_chain_with, generate_with,
    import_evm_lines_with, send_with,
};
use obsyd_core::db::{ActivityLog, PriceUpdate, Prices, RunStatus, Runs, iso_utc};
use obsyd_core::limits::Usd;
use obsyd_core::runs::{Pricing, RunBook, RunSigningHandler};
use obsyd_core::sidecar::{Sidecar, SidecarCommand, SidecarError, Tap};
use obsyd_core::vault::{Clock, PasswordInput, SecretId, SystemClock};
use serde_json::Value;

const RECIPIENT: &str = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";
const USDC: &str = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const ETHER: u128 = 1_000_000_000_000_000_000;

struct Bench {
    vault: Arc<VaultHandle>,
    book: Arc<RunBook>,
    chain: LocalChain,
    wallet: String,
    address: String,
    secret: SecretId,
    _scratch: Scratch,
}

/// A vault with one funded wallet, ETH priced, and Ethereum (chain 1) served by the local chain as an own RPC.
fn bench() -> Bench {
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
fn signing(bench: &Bench, pricing: Option<Arc<dyn Pricing>>) -> RunSigningHandler {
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

fn start(bench: &Bench, command: SidecarCommand) -> (Sidecar, Tap) {
    let tap: Tap = Arc::new(Mutex::new(Vec::new()));
    let sidecar = Sidecar::start_tapped(
        command,
        Arc::new(signing(bench, None)),
        Some(Arc::clone(&tap)),
    )
    .expect("the sidecar starts");
    (sidecar, tap)
}

fn node(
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
fn serve_ethereum(bench: &Bench, sidecar: &Sidecar) {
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

fn transfer(bench: &Bench, asset: &str, amount: &str) -> TransferRequest {
    TransferRequest {
        wallet_id: bench.wallet.clone(),
        network: "evm:1".to_owned(),
        asset: asset.to_owned(),
        to: RECIPIENT.to_owned(),
        amount: amount.to_owned(),
    }
}

fn send(
    bench: &Bench,
    sidecar: &Sidecar,
    request: &TransferRequest,
) -> Result<String, TransferError> {
    let now = || SystemClock.now_ms();
    send_with(&bench.vault, &bench.book, &node(sidecar), request, &now)
        .0
        .map(|sent| sent.hash)
}

fn last_run(bench: &Bench) -> (RunStatus, Vec<String>) {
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

/// A stand-in sidecar from the real modules whose `sign_request` asks for one wei more than the claim.
fn tampering_sidecar() -> SidecarCommand {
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
