//! W01 criterion 2 (ADR 0041) on recorded answers: after a refresh the wallet list carries the value and the time
//! of the data; when the network drops, a refresh names the silent source and the list keeps the last value with
//! its old time. No public network; the ignored test asks it by hand (criterion 1).

mod common;

use common::Scratch;
use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::{RecordedServer, WALLET, import_vector_wallets, redirected};
use obsyd_core::commands::{
    Source, SourceKind, VaultHandle, WalletRow, list_wallets_with, refresh_portfolio_with,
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
        kind: SourceKind::Evm,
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

#[test]
#[ignore = "asks the public nodes of the five default networks and DefiLlama"]
fn a_generated_wallet_is_read_from_the_public_networks_and_listed() {
    use obsyd_core::commands::{
        ChainKey, GenerateWallets, generate_with, iso_utc, resolve_sources,
    };
    use obsyd_core::db::Balances;
    use obsyd_core::vault::{Clock, SystemClock};
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let made = vault
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("generates");
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let database = vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open");
    let sources = resolve_sources(Some(&database));
    let now = iso_utc(SystemClock.now_ms());
    let report = refresh_portfolio_with(&vault, &node, &sources, None, &now)
        .0
        .expect("refreshes");
    assert!(
        report.failed.is_empty(),
        "every public source answers: {report:?}"
    );
    let stored = Balances::new(database)
        .for_wallet(&made[0].id)
        .expect("reads");
    let natives: Vec<(&str, &str)> = stored
        .iter()
        .map(|b| (b.chain_key.as_str(), b.asset.as_str()))
        .collect();
    eprintln!("stored balances of {}: {natives:?}", made[0].address);
    assert_eq!(
        stored.len(),
        5,
        "the native coin of each network is written"
    );
    assert!(
        stored
            .iter()
            .all(|b| b.amount_raw == "0" && b.fetched_at == now)
    );
    let row = listed_by_address(&vault, &made[0].address);
    eprintln!("listed: {row:?}");
    assert_eq!(row.updated_at.as_deref(), Some(now.as_str()));
    let usd = row.usd.expect("a fresh wallet is valued at $0");
    assert!(usd.raw.bytes().all(|b| b == b'0'));
}

fn listed_by_address(vault: &VaultHandle, address: &str) -> WalletRow {
    let list = vault
        .call(|v| Ok(list_wallets_with(v)))
        .0
        .expect("runs")
        .expect("lists");
    list.into_iter()
        .find(|w| w.address == address)
        .expect("the wallet is listed")
}
