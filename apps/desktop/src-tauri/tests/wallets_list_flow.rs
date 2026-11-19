//! W01 criterion 2 (ADR 0041) on recorded answers: after a refresh the wallet list carries the value and the time
//! of the data; when the network drops, a refresh names the silent source and the list keeps the last value with
//! its old time. No public network.

mod common;

use common::Scratch;
use common::evm::{opened_vault, tapped_sidecar};
use common::evm_data::{RecordedServer, WALLET, import_vector_wallets, redirected};
use obsyd_core::commands::{
    Source, VaultHandle, WalletRow, list_wallets_with, refresh_portfolio_with,
};

const T1: &str = "2026-11-19T10:00:00Z";
const T2: &str = "2026-11-19T11:00:00Z";

fn ethereum_at(url: &str) -> Source {
    Source {
        name: "Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: url.to_owned(),
        symbol: "ETH".to_owned(),
        history_url: None,
        last_data: None,
    }
}

fn listed(vault: &VaultHandle) -> WalletRow {
    let list = vault
        .call(|v| Ok(list_wallets_with(v)))
        .0
        .expect("runs")
        .expect("lists");
    list.into_iter()
        .find(|w| w.address == WALLET)
        .expect("the wallet is listed")
}

#[test]
fn the_list_keeps_the_last_value_and_its_time_when_the_network_drops() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_vector_wallets(&vault);
    let server = RecordedServer::start();
    let (sidecar, _) = tapped_sidecar();
    let node = redirected(&sidecar, &server.url);
    let sources = [ethereum_at(&server.url)];

    let report = refresh_portfolio_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert!(report.failed.is_empty(), "{report:?}");
    let before = listed(&vault);
    assert_eq!(before.chain, "evm");
    assert!(before.usd.is_some(), "the recorded prices value the wallet");
    assert_eq!(before.updated_at.as_deref(), Some(T1));

    server.silence();
    let report = refresh_portfolio_with(&vault, &node, &sources, None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Ethereum"]);
    let after = listed(&vault);
    assert_eq!(after.usd, before.usd, "the last value stays");
    assert_eq!(after.updated_at.as_deref(), Some(T1), "with its own time");
}
