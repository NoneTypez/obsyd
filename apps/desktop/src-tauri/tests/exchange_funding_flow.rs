//! E10 (ADR 0068) end to end: a vault on files, the real sidecar running ccxt and the stub exchange, which checks
//! every signature on its own and keeps the funding account of OKX and KuCoin: a withdrawal over what funding
//! holds gets the exchange's «insufficient balance», a transfer moves the coin from trading to funding.
//! - A refresh reads the funding account too: a deposit that landed there shows in the balances (criterion 1).
//! - A batch of withdrawals tops up funding inside its run and goes through without «insufficient balance»; a
//!   transfer outside a run is never signed and the exchange never sees it; the secret and the KuCoin passphrase
//!   never cross to the sidecar (criterion 2).
//!
//! Needs Node 26 on `PATH`. All keys and addresses are fictional.

mod common;

use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use common::exchange_bench::{Bench, PASSPHRASE, bench, connect, key, node};
use obsyd_core::commands::{
    BatchBook, BatchLimits, BatchOpStatus, BatchRequest, BatchRunner, SidecarBatch,
    TransferDirection, batch_timeout, refresh_exchanges_with, start_batch_with,
};
use obsyd_core::db::{
    Database, ExchangeAsset, ExchangeBalances, Exchanges, NewWallet, PriceUpdate, Prices,
    WalletOrigin, Wallets, iso_utc,
};
use obsyd_core::signer::exchange::ExchangeId;
use obsyd_core::vault::{Clock, SecretBytes, SecretKind, SystemClock};
use serde_json::json;

/// EIP-55 addresses of the standard's own examples.
const WALLETS: [&str; 3] = [
    "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
    "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
];

fn now() -> u64 {
    SystemClock.now_ms()
}

fn database(bench: &Bench) -> Database {
    bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

fn wallets(bench: &Bench) -> Vec<String> {
    WALLETS
        .iter()
        .enumerate()
        .map(|(n, address)| {
            let byte = 7 + u8::try_from(n).expect("few");
            let (secret, _) = bench
                .vault
                .call(|v| v.put(SecretKind::PrivateKey, SecretBytes::new(vec![byte; 32])));
            Wallets::new(database(bench))
                .insert(NewWallet {
                    profile_id: None,
                    chain_key: "evm".to_owned(),
                    address: (*address).to_owned(),
                    secret_id: secret.expect("stores a key"),
                    origin: WalletOrigin::Generated,
                    label: format!("Farm 00{n} · EVM"),
                })
                .expect("adds a wallet")
        })
        .collect()
}

/// An account of `id` that may withdraw, with 1 ETH on its trading account.
fn account(bench: &Bench, id: ExchangeId) -> String {
    let (api_key, secret) = key(id, "ok");
    let account = connect(bench, id, &api_key, &secret);
    let database = database(bench);
    Exchanges::new(database.clone())
        .set_permissions(&account, "read,spot,withdraw")
        .expect("stores the rights");
    let eth = [ExchangeAsset::parse("ETH", "1", "0").expect("amount")];
    ExchangeBalances::new(database.clone())
        .replace(&account, &eth, &iso_utc(now()))
        .expect("writes");
    let price = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "3000".to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    Prices::new(database)
        .write(&[price], &iso_utc(now()))
        .expect("a price");
    account
}

/// The routes of the signed requests the stub exchange answered, in order.
fn seen_by_the_exchange(bench: &Bench) -> Vec<String> {
    let host = bench.stub.origin.trim_start_matches("http://");
    let mut stream = TcpStream::connect(host).expect("the stub listens");
    let ask = format!("GET /__seen HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n");
    stream.write_all(ask.as_bytes()).expect("asks");
    let mut answer = String::new();
    stream.read_to_string(&mut answer).expect("reads");
    // The answer is chunked: the list is between its first `[` and its last `]`.
    let (start, end) = (
        answer.find('[').expect("a list"),
        answer.rfind(']').expect("a list"),
    );
    serde_json::from_str(&answer[start..=end]).expect("a list")
}

fn traffic(bench: &Bench) -> String {
    String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned()
}

#[test]
fn a_deposit_on_the_funding_account_shows_after_a_refresh() {
    let bench = bench();
    for id in [ExchangeId::Okx, ExchangeId::Kucoin] {
        let (api_key, secret) = key(id, "ok");
        let account = connect(&bench, id, &api_key, &secret);
        let node = node(&bench, &bench.stub.origin);
        let report = refresh_exchanges_with(&bench.vault, &node, Some(id.into()), &iso_utc(now()))
            .0
            .expect("refreshes");
        assert!(report.failed.is_empty(), "{id:?}");
        let held = ExchangeBalances::new(database(&bench))
            .of_account(&account)
            .expect("reads");
        let eth = held.holdings.iter().find(|h| h.asset == "ETH");
        // ETH is on the funding account only (the trading account of the recording holds none).
        let eth = eth.unwrap_or_else(|| panic!("{id:?}: the deposit shows"));
        assert_eq!(eth.free, ("5".to_owned(), 1), "{id:?}");
        let traded = ExchangeBalances::new(database(&bench))
            .trading_of(&account)
            .expect("reads");
        assert!(traded.holdings.iter().all(|h| h.asset != "ETH"), "{id:?}");
    }
}

fn request(id: ExchangeId, wallets: &[String]) -> BatchRequest {
    BatchRequest {
        direction: TransferDirection::Withdraw,
        exchange: id.as_str().to_owned(),
        wallet_ids: Some(wallets.to_vec()),
        account_id: None,
        token: "ETH@evm:42161".to_owned(),
        amount: "0.25".to_owned(),
        roll: 1,
        limits: BatchLimits {
            max_usd: "5000".to_owned(),
            max_operations: 10,
        },
    }
}

#[test]
fn a_batch_of_withdrawals_tops_up_funding_and_goes_through() {
    let bench = bench();
    let wallets = wallets(&bench);
    for (id, transfer, withdrawal) in [
        (
            ExchangeId::Okx,
            "POST /api/v5/asset/transfer",
            "POST /api/v5/asset/withdrawal",
        ),
        (
            ExchangeId::Kucoin,
            "POST /api/v3/accounts/universal-transfer",
            "POST /api/v3/withdrawals",
        ),
    ] {
        account(&bench, id);
        let ask = |method: &str, params| bench.sidecar.call(method, params, batch_timeout(method));
        let node = SidecarBatch::new(ask, Some(bench.stub.origin.clone()));
        let batches = BatchBook::default();
        let runner = BatchRunner {
            vault: &bench.vault,
            runs: &bench.book,
            node: &node,
            batches: &batches,
            now: &now,
            progress: &|_| {},
            confirm_rounds: 1,
            pause: Duration::ZERO,
        };
        let before = seen_by_the_exchange(&bench).len();
        let state = start_batch_with(&runner, &request(id, &wallets), 3)
            .0
            .expect("runs");
        let statuses: Vec<BatchOpStatus> = state.ops.iter().map(|op| op.status).collect();
        assert!(
            statuses
                .iter()
                .all(|s| matches!(s, BatchOpStatus::Sent | BatchOpStatus::Confirmed)),
            "{id:?}: {statuses:?} {:?}",
            state.ops.iter().map(|op| op.error).collect::<Vec<_>>()
        );
        let seen = seen_by_the_exchange(&bench).split_off(before);
        let writes: Vec<&str> = seen
            .iter()
            .map(String::as_str)
            .filter(|route| route.starts_with("POST"))
            .collect();
        // Funding holds 0.5 ETH: the first withdrawal (0.25 + 0.0001 fee) fits, the second lacks 0.0002 and the
        // third all of 0.2501.
        assert_eq!(
            writes,
            [withdrawal, transfer, withdrawal, transfer, withdrawal],
            "{id:?}"
        );
    }
    let traffic = traffic(&bench);
    assert!(!traffic.contains("fictional-okx-secret-ok"));
    assert!(!traffic.contains("fictional-kucoin-secret-ok"));
    // OKX takes its passphrase as a header in plain (ADR 0059); KuCoin's leaves the vault only as its HMAC.
    let kucoin: String = traffic
        .split('\n')
        .filter(|line| line.contains("KC-API-"))
        .collect();
    assert!(!kucoin.is_empty());
    assert!(!kucoin.contains(PASSPHRASE));
}

#[test]
fn a_transfer_outside_a_run_is_never_signed_and_never_reaches_the_exchange() {
    let bench = bench();
    let account = account(&bench, ExchangeId::Okx);
    let params = json!({
        "exchange": "okx",
        "account": account,
        "baseUrl": bench.stub.origin,
        "run": "no-such-run",
        "transfer": { "coin": "ETH", "amount": "0.5", "clientId": "t0000000000000009" },
    });
    let answer = bench
        .sidecar
        .call("exchange.transfer", params, Duration::from_secs(30));
    assert!(answer.is_err(), "{answer:?}");
    let seen = seen_by_the_exchange(&bench);
    assert!(
        seen.iter().all(|route| !route.contains("/asset/transfer")),
        "{seen:?}"
    );
}
