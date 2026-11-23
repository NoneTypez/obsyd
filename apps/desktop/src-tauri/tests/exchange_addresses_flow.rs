//! E05 end to end (ADR 0063): main accounts of the eight exchanges in a vault on files, the real sidecar running
//! ccxt and the stub exchange that checks every signature. «Pull via API» asks each account for its deposit address
//! in Arbitrum with its own key; the address of the recorded answer goes to the one wallet waiting there, in EIP-55.
//! Two wallets waiting on one account get nothing (a shared address is never used), and a silent exchange writes
//! nothing. All keys and addresses are fictional.

mod common;

use common::exchange_bench::{Bench, bench, connect, key, node};
use obsyd_core::commands::{PullGate, list_deposit_addresses_with, pull_deposit_addresses_with};
use obsyd_core::db::{Binding, DepositAddresses, NewWallet, WalletOrigin, Wallets};
use obsyd_core::signer::deposit::deposit_address;
use obsyd_core::signer::exchange::ExchangeId;
use obsyd_core::vault::{SecretBytes, SecretKind};

const ARBITRUM: &str = "evm:42161";

/// The address of each exchange's recorded answer for ETH in Arbitrum (`test/fixtures/exchanges`).
fn recorded(id: ExchangeId) -> String {
    let n = ExchangeId::ALL
        .iter()
        .position(|e| *e == id)
        .expect("known")
        + 1;
    let text = format!("0x00000000000000000000000000000000000e05{n:02}");
    deposit_address(ARBITRUM, &text).expect("an EVM address")
}

fn waiting_wallet(bench: &Bench, account: &str, n: usize) -> String {
    let (secret, events) = bench
        .vault
        .call(|v| v.put(SecretKind::PrivateKey, SecretBytes::new(vec![7; 32])));
    drop(events);
    let database = bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let wallet = Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: format!("0x00000000000000000000000000000000000b{n:04}"),
            secret_id: secret.expect("stores a key"),
            origin: WalletOrigin::Generated,
            label: format!("Farm {n:03} · EVM"),
        })
        .expect("adds a wallet");
    DepositAddresses::new(database)
        .bind(&Binding {
            wallet_id: wallet.clone(),
            account_id: account.to_owned(),
            network: ARBITRUM.to_owned(),
        })
        .expect("binds");
    wallet
}

fn accounts(bench: &Bench) -> Vec<(ExchangeId, String)> {
    ExchangeId::ALL
        .into_iter()
        .map(|id| {
            let (api_key, secret) = key(id, "ok");
            (id, connect(bench, id, &api_key, &secret))
        })
        .collect()
}

#[test]
fn every_exchange_gives_its_address_to_the_one_wallet_waiting_and_never_a_shared_one() {
    let bench = bench();
    let stub = node(&bench, &bench.stub.origin);
    for (n, (id, account)) in accounts(&bench).into_iter().enumerate() {
        waiting_wallet(&bench, &account, n * 2);
        if id == ExchangeId::Binance {
            waiting_wallet(&bench, &account, n * 2 + 1);
        }
        let report = pull_deposit_addresses_with(
            &bench.vault,
            &stub,
            &PullGate::default(),
            id.as_str(),
            &mut |_, _| {},
        )
        .0
        .unwrap_or_else(|error| panic!("{id:?}: {error:?}"));
        let rows = list_deposit_addresses_with(&bench.vault, id.as_str())
            .0
            .expect("lists")
            .rows;
        if id == ExchangeId::Binance {
            assert_eq!(
                (report.found, report.still_missing),
                (0, 2),
                "two wallets on one account"
            );
            assert!(rows.iter().all(|row| row.address.is_none()));
        } else {
            assert_eq!(
                (report.checked, report.found, report.failed),
                (1, 1, 0),
                "{id:?}"
            );
            assert_eq!(
                rows[0].address.as_deref(),
                Some(recorded(id).as_str()),
                "{id:?}"
            );
        }
    }
}

#[test]
fn a_silent_exchange_writes_nothing_and_keeps_its_wallets_waiting() {
    let bench = bench();
    let silent = node(&bench, &bench.silent);
    let (_, account) = accounts(&bench).remove(3);
    waiting_wallet(&bench, &account, 1);
    let report = pull_deposit_addresses_with(
        &bench.vault,
        &silent,
        &PullGate::default(),
        "kucoin",
        &mut |_, _| {},
    )
    .0
    .expect("pulls");
    assert_eq!(
        (
            report.checked,
            report.found,
            report.still_missing,
            report.failed
        ),
        (1, 0, 1, 1)
    );
    let rows = list_deposit_addresses_with(&bench.vault, "kucoin")
        .0
        .expect("lists")
        .rows;
    assert_eq!(rows[0].address, None);
}
