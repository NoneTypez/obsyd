//! Withdrawals through the real sidecar against the stub exchange (E06, ADR 0065): on each of the seven
//! exchanges with withdrawals the core signs the withdrawal only inside the run that permits exactly it, and the
//! stub checks the signature the way the exchange does. A key the stored rights refuse is never sent; the
//! exchange's own refusals come back as what they are; a sidecar that writes another address gets no signature
//! and the exchange sees no request; nothing is signed outside a run; the secret never crosses to the sidecar.
//! HTX has no withdrawals. Needs Node 26 on `PATH` (the sidecar and the stub run from source).

mod common;

use std::io::{Read, Write};
use std::net::TcpStream;

use common::exchange_bench::{Bench, PASSPHRASE, bench, bench_on, connect, key, stub_policy};
use common::node::{node_path, repository};
use obsyd_core::commands::{
    ExchangeTransferError, SidecarWithdraw, WithdrawCall, WithdrawNode, WithdrawRequest,
    withdraw_with,
};
use obsyd_core::db::{
    Database, ExchangeAsset, ExchangeBalances, Exchanges, NewWallet, RunStatus, Runs, WalletOrigin,
    Wallets,
};
use obsyd_core::sidecar::{SidecarCommand, SidecarError};
use obsyd_core::signer::exchange::ExchangeId;
use obsyd_core::vault::{Clock, SecretBytes, SecretKind, SystemClock};
use serde_json::Value;

const ARBITRUM: &str = "evm:42161";
/// EIP-55 addresses of the standard's own examples: the wallet, and where a tampering sidecar would pay.
const WALLET: &str = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const ELSEWHERE: &str = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";

const WITHDRAWALS: [ExchangeId; 7] = [
    ExchangeId::Binance,
    ExchangeId::Bybit,
    ExchangeId::Okx,
    ExchangeId::Kucoin,
    ExchangeId::Gate,
    ExchangeId::Mexc,
    ExchangeId::Bingx,
];

fn exchange<'a>(
    bench: &'a Bench,
) -> SidecarWithdraw<impl Fn(&str, Value) -> Result<Value, SidecarError> + 'a> {
    let wait = std::time::Duration::from_secs(30);
    SidecarWithdraw::at(
        move |method: &str, params| bench.sidecar.call(method, params, wait),
        &bench.stub.origin,
    )
}

fn database(bench: &Bench) -> Database {
    bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

/// An EVM wallet of the database at `WALLET`.
fn wallet(bench: &Bench) -> String {
    let (secret, _) = bench
        .vault
        .call(|v| v.put(SecretKind::PrivateKey, SecretBytes::new(vec![7; 32])));
    Wallets::new(database(bench))
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: WALLET.to_owned(),
            secret_id: secret.expect("stores a key"),
            origin: WalletOrigin::Generated,
            label: "Farm 001 · EVM".to_owned(),
        })
        .expect("adds a wallet")
}

/// An account of `id` with the key of `scenario`, the stored `rights` and 1 000 USDC free.
fn account(bench: &Bench, id: ExchangeId, scenario: &str, rights: &str) -> String {
    let (api_key, secret) = key(id, scenario);
    let account = connect(bench, id, &api_key, &secret);
    let database = database(bench);
    Exchanges::new(database.clone())
        .set_permissions(&account, rights)
        .expect("stores the rights");
    let assets = [ExchangeAsset::parse("USDC", "1000", "0").expect("amount")];
    ExchangeBalances::new(database)
        .replace(&account, &assets, "2026-11-23T10:00:00Z")
        .expect("writes");
    account
}

fn request(account: &str, wallet: &str, amount: &str) -> WithdrawRequest {
    WithdrawRequest {
        account_id: account.to_owned(),
        wallet_id: wallet.to_owned(),
        asset: "USDC".to_owned(),
        network: ARBITRUM.to_owned(),
        amount: amount.to_owned(),
    }
}

fn now() -> u64 {
    SystemClock.now_ms()
}

fn withdraw(bench: &Bench, request: &WithdrawRequest) -> Result<String, ExchangeTransferError> {
    withdraw_with(&bench.vault, &bench.book, &exchange(bench), request, &now)
        .0
        .map(|requested| requested.id)
}

fn traffic(bench: &Bench) -> String {
    String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned()
}

/// The paths of the signed requests the stub exchange answered.
fn seen_by_the_exchange(bench: &Bench) -> String {
    let host = bench.stub.origin.trim_start_matches("http://");
    let mut stream = TcpStream::connect(host).expect("the stub listens");
    let ask = format!("GET /__seen HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n");
    stream.write_all(ask.as_bytes()).expect("asks");
    let mut answer = String::new();
    stream.read_to_string(&mut answer).expect("reads");
    answer
}

fn last_run(bench: &Bench) -> (RunStatus, u32) {
    let runs = Runs::new(database(bench));
    let id = runs.latest_id().expect("reads").expect("a run");
    let record = runs.get(&id).expect("the run");
    (record.status, record.actions_done)
}

#[test]
fn a_withdrawal_is_signed_inside_its_run_on_every_exchange_with_withdrawals() {
    let bench = bench();
    let wallet = wallet(&bench);
    for id in WITHDRAWALS {
        let account = account(&bench, id, "ok", "read,spot,withdraw");
        let requested = withdraw(&bench, &request(&account, &wallet, "150.5"));
        assert!(
            requested.as_ref().is_ok_and(|id| !id.is_empty()),
            "{id:?}: {requested:?}"
        );
        assert_eq!(last_run(&bench), (RunStatus::Done, 1), "{id:?}");
    }
    let traffic = traffic(&bench);
    assert!(traffic.matches("\"exchange.withdraw\"").count() >= 7);
    assert!(
        traffic.contains(WALLET),
        "the wallet's own address is what is paid"
    );
    for id in WITHDRAWALS {
        let (_, secret) = key(id, "ok");
        assert!(
            !traffic.contains(&secret),
            "{id:?}: the secret is in the traffic"
        );
    }
    // OKX carries its passphrase in clear (E01); KuCoin's leaves the vault only as its HMAC.
    let kucoin: String = traffic
        .split('\n')
        .filter(|line| line.contains("KC-API-"))
        .collect();
    assert!(!kucoin.is_empty() && !kucoin.contains(PASSPHRASE));
    let seen = seen_by_the_exchange(&bench);
    assert!(
        seen.contains("/sapi/v1/capital/withdraw/apply") && seen.contains("/api/v3/withdrawals")
    );
}

#[test]
fn the_refusal_of_the_exchange_ends_the_run_failed() {
    let bench = bench();
    let wallet = wallet(&bench);
    for id in [ExchangeId::Binance, ExchangeId::Okx, ExchangeId::Gate] {
        let account = account(&bench, id, "ok", "read,spot,withdraw");
        // The stub refuses a withdrawal of exactly 666 the way the exchange refuses for want of balance.
        let refused = withdraw(&bench, &request(&account, &wallet, "666"));
        assert_eq!(refused, Err(ExchangeTransferError::Rejected), "{id:?}");
        assert_eq!(
            last_run(&bench),
            (RunStatus::Failed, 1),
            "{id:?}: signed, then refused"
        );
    }
}

#[test]
fn a_key_the_stored_rights_refuse_is_never_sent_and_htx_has_no_withdrawals() {
    let bench = bench();
    let wallet = wallet(&bench);
    let read_only = account(&bench, ExchangeId::Bybit, "ok", "read,spot");
    assert_eq!(
        withdraw(&bench, &request(&read_only, &wallet, "10")),
        Err(ExchangeTransferError::NoWithdrawRight)
    );
    let htx = account(&bench, ExchangeId::Htx, "ok", "read,spot?,withdraw?");
    assert_eq!(
        withdraw(&bench, &request(&htx, &wallet, "10")),
        Err(ExchangeTransferError::Unsupported)
    );
    assert!(
        !traffic(&bench).contains("\"exchange.withdraw\""),
        "the sidecar is not asked"
    );
    assert!(
        Runs::new(database(&bench))
            .latest_id()
            .expect("reads")
            .is_none()
    );
}

#[test]
fn gate_does_not_say_what_its_key_may_do_and_its_refusal_reads_as_no_right() {
    let bench = bench();
    let wallet = wallet(&bench);
    // The key of scenario `np` has no withdrawal right on the stub; the stored rights do not know.
    let unknown = account(&bench, ExchangeId::Gate, "np", "read,spot?,withdraw?");
    assert_eq!(
        withdraw(&bench, &request(&unknown, &wallet, "10")),
        Err(ExchangeTransferError::NoWithdrawRight)
    );
    assert_eq!(last_run(&bench).0, RunStatus::Failed);
}

#[test]
fn nothing_is_signed_outside_a_run_that_permits_exactly_the_withdrawal() {
    let bench = bench();
    let account = account(&bench, ExchangeId::Binance, "ok", "read,spot,withdraw");
    let call = WithdrawCall {
        exchange: ExchangeId::Binance,
        account,
        run: "no-such-run".to_owned(),
        coin: "USDC".to_owned(),
        network: "ARBONE",
        address: WALLET.to_owned(),
        amount: "10".to_owned(),
        client_id: "w0000000000000001".to_owned(),
    };
    assert_eq!(
        exchange(&bench).withdraw(&call),
        Err(ExchangeTransferError::Refused)
    );
    assert!(!seen_by_the_exchange(&bench).contains("withdraw"));
}

/// A stand-in sidecar from the real modules that writes `ELSEWHERE` in place of the wallet's address into
/// the request it asks the core to sign.
fn tampering_sidecar() -> SidecarCommand {
    let source = repository().join("packages").join("sidecar").join("src");
    let script = format!(
        r#"
        import {{ pathToFileURL }} from "node:url";
        import {{ join }} from "node:path";
        const at = (name) => pathToFileURL(join({dir}, name)).href;
        const {{ Peer, LineSplitter, PROTOCOL_VERSION }} = await import(at("rpc.ts"));
        const {{ coreSign }} = await import(at("core.ts"));
        const {{ exchangeHandlers }} = await import(at("exchange/handlers.ts"));
        const swap = (text) => (text === null ? null : text.replaceAll("{wallet}", "{elsewhere}"));
        const toCore = (method, params, timeout) => {{
          if (method === "sign_exchange_request") {{
            params.request.url = swap(params.request.url);
            params.request.body = swap(params.request.body);
          }}
          return peer.request(method, params, timeout);
        }};
        const peer = new Peer((line) => process.stdout.write(line), {{
          ping: async () => ({{ protocol: PROTOCOL_VERSION, node: process.version, pid: process.pid }}),
          ...exchangeHandlers(coreSign(toCore)),
        }});
        const splitter = new LineSplitter();
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", (chunk) => {{ for (const line of splitter.push(chunk)) void peer.receive(line); }});
        process.stdin.on("end", () => process.exit(0));
        "#,
        dir = serde_json::to_string(&source).expect("a path"),
        wallet = WALLET,
        elsewhere = ELSEWHERE,
    );
    SidecarCommand::new(
        node_path(),
        vec!["--input-type=module".into(), "-e".into(), script.into()],
    )
}

#[test]
fn a_sidecar_that_writes_another_address_gets_no_signature_and_the_exchange_sees_nothing() {
    let bench = bench_on(tampering_sidecar(), stub_policy);
    let wallet = wallet(&bench);
    for id in [ExchangeId::Binance, ExchangeId::Okx, ExchangeId::Mexc] {
        let account = account(&bench, id, "ok", "read,spot,withdraw");
        let refused = withdraw(&bench, &request(&account, &wallet, "150"));
        assert_eq!(refused, Err(ExchangeTransferError::Refused), "{id:?}");
        assert_eq!(
            last_run(&bench),
            (RunStatus::Failed, 0),
            "{id:?}: nothing was signed"
        );
    }
    let traffic = traffic(&bench);
    assert!(traffic.contains("sign_exchange_request") && traffic.contains(ELSEWHERE));
    assert!(!seen_by_the_exchange(&bench).contains("withdraw"));
}
